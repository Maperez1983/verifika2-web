import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import test from "node:test";
import pg from "pg";
import { archivaAccesosAntiguos } from "../buyer-access.js";

const ejecuta = promisify(execFile);
const servidorHub = fileURLToPath(new URL("../server.js", import.meta.url));

async function puertoLibre() {
  const servidor = net.createServer();
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const { port } = servidor.address();
  await new Promise((ok) => servidor.close(ok));
  return port;
}

test("si no se puede guardar una solicitud, el hub responde, sigue en pie y no escribe sus datos", async (t) => {
  const bin = (n) => (process.env.POSTGRES_BIN ? path.join(process.env.POSTGRES_BIN, n) : execFileSync("sh", ["-c", `command -v ${n}`], { encoding: "utf8" }).trim());
  let root; let para; let url;
  try {
    root = await mkdtemp(path.join(os.tmpdir(), "verifika2-leads-pg-"));
    const port = await puertoLibre();
    const data = path.join(root, "data");
    await ejecuta(bin("initdb"), ["-D", data, "-U", "postgres", "--auth=trust", "--encoding=UTF8", "--no-locale"]);
    await ejecuta(bin("pg_ctl"), ["-D", data, "-l", path.join(root, "log"), "-o", `-F -p ${port} -h 127.0.0.1 -k ${root}`, "-w", "start"]);
    para = () => ejecuta(bin("pg_ctl"), ["-D", data, "-m", "fast", "-w", "stop"]);
    url = `postgres://postgres@127.0.0.1:${port}/postgres`;
  } catch (error) {
    if (root) await rm(root, { recursive: true, force: true });
    if (process.env.REQUIRE_POSTGRES_INTEGRATION === "1") throw error;
    t.skip(`PostgreSQL local no disponible: ${error.message}`);
    return;
  }

  const port = await puertoLibre();
  const token = "secreto-de-prueba";
  let salida = "";
  const hub = spawn(process.execPath, [servidorHub], {
    env: { PATH: process.env.PATH, PORT: String(port), DATABASE_URL: url, DATABASE_SSL_MODE: "disable", HUB_TOKEN: token, CRM_OUTBOX_WORKER_INTERVAL_MS: "0", BUYER_CODE_SALT: "sal-de-prueba" },
  });
  hub.stdout.on("data", (d) => { salida += d; });
  hub.stderr.on("data", (d) => { salida += d; });
  const pool = new pg.Pool({ connectionString: url });
  pool.on("error", () => {}); // Al parar PostgreSQL puede quedar una conexión cerrándose.
  const envia = () => fetch(`http://127.0.0.1:${port}/v1/leads`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ persona: "propietario", contact: "600000000", name: "Nombre Inventado" }),
    signal: AbortSignal.timeout(5000),
  });

  try {
    for (let i = 0; i < 100 && !salida.includes("listening on"); i += 1) await new Promise((ok) => setTimeout(ok, 100));
    assert.match(salida, /listening on/);
    assert.equal((await envia()).status, 200);

    // Una restricción que ninguna fila cumple: PostgreSQL devuelve la fila entera en el error.
    await pool.query("alter table public.leads add constraint falla check (false) not valid");
    const fallida = await envia();
    assert.equal(fallida.status, 500);
    assert.deepEqual(await fallida.json(), { ok: false, error: "lead_not_saved" });

    await pool.query("alter table public.leads drop constraint falla");
    assert.equal((await envia()).status, 200, "el hub sigue atendiendo");
    assert.match(salida, /lead save failed 23514/);
    assert.doesNotMatch(salida, /600000000|Nombre Inventado/);

    // Una solicitud no da acceso a nadie: el código es de quien tenga el correo.
    const pide = async (ruta, cuerpo) => {
      const res = await fetch(`http://127.0.0.1:${port}${ruta}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(5000),
      });
      return { status: res.status, body: await res.json() };
    };
    const compradores = async () => (await pool.query("select contact from public.buyers order by contact")).rows.map((r) => r.contact);
    const solicitud = await pide("/v1/leads", { persona: "comprador", contact: "ana@example.com", email: "ana@example.com", phone: "600111222" });
    assert.deepEqual(Object.keys(solicitud.body).sort(), ["id", "ok"]);
    assert.deepEqual(await compradores(), []);

    // El acceso es solo del correo, y el código sale una vez.
    const acceso = await pide("/v1/buyers/access", { email: " Ana@Example.com " });
    assert.match(acceso.body.code, /^CB-[A-Z]{4}-[2-9]{4}$/);
    assert.deepEqual(await compradores(), ["ana@example.com"]);
    assert.deepEqual((await pide("/v1/buyers/access", { email: "ana@example.com" })).body, { ok: true });
    await pide("/v1/leads", { persona: "comprador", contact: "600333444", email: "ana@example.com", phone: "600333444" });
    assert.deepEqual(await compradores(), ["ana@example.com"], "otro contacto no hereda el acceso");
    const entra = (contact) => pide("/v1/buyers/verify", { contact, code: acceso.body.code });
    assert.equal((await entra("ana@example.com")).status, 200);
    assert.equal((await entra("600111222")).status, 401);
    assert.equal((await pide("/v1/buyers/access", { email: "600111222" })).status, 400);

    // El teléfono se guarda como se escribió, pero el comprador entra con él normalizado.
    await pide("/v1/leads", { persona: "comprador", contact: "+34 600 555-666" });
    await pide("/v1/leads", { persona: "comprador", contact: "luis@example.com", email: "luis@example.com", phone: "600 555 666" });
    const suyas = await fetch(`http://127.0.0.1:${port}/v1/buyers/leads?contact=600555666`, { headers: { authorization: `Bearer ${token}` } });
    assert.equal((await suyas.json()).leads.length, 2);

    // Solo se deshace con su código, y entonces se puede volver a crear.
    assert.equal((await pide("/v1/buyers/access/discard", { email: "ana@example.com", code: "CB-AAAA-2222" })).body.ok, false);
    assert.equal((await entra("ana@example.com")).status, 200);
    assert.equal((await pide("/v1/buyers/access/discard", { email: "ana@example.com", code: acceso.body.code })).body.ok, true);
    assert.equal((await entra("ana@example.com")).status, 401);
    const nuevo = (await pide("/v1/buyers/access", { email: "ana@example.com" })).body.code;
    assert.equal((await pide("/v1/buyers/verify", { contact: "ana@example.com", code: nuevo })).status, 200);

    // Solo se archivan los accesos antiguos que la agencia no ha tocado, y una sola vez.
    await pool.query(`insert into public.buyers(contact, code_hash, services, created_at, updated_at) values
      ('antiguo@example.com', 'x', '[]', '2026-12-01', '2026-12-01'),
      ('con-servicio@example.com', 'x', '["purchase_tracking"]', '2026-12-01', '2026-12-01'),
      ('renovado@example.com', 'x', '[]', '2026-12-01', '2026-12-02')`);
    assert.equal(await archivaAccesosAntiguos(pool), 1);
    const archivados = async () => (await pool.query("select contact from public.buyers where status='archived'")).rows.map((r) => r.contact);
    assert.deepEqual(await archivados(), ["antiguo@example.com"]);
    await pool.query("update public.buyers set status='active' where contact='antiguo@example.com'");
    assert.equal(await archivaAccesosAntiguos(pool), 0, "si se reactiva a mano, se respeta");
    assert.doesNotMatch(salida, /ana@example\.com|CB-[A-Z]{4}/i);
  } finally {
    hub.kill();
    await pool.end();
    await para();
    await rm(root, { recursive: true, force: true });
  }
});
