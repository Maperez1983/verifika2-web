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
    env: { PATH: process.env.PATH, PORT: String(port), DATABASE_URL: url, DATABASE_SSL_MODE: "disable", HUB_TOKEN: token, CRM_OUTBOX_WORKER_INTERVAL_MS: "0" },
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
  } finally {
    hub.kill();
    await pool.end();
    await para();
    await rm(root, { recursive: true, force: true });
  }
});
