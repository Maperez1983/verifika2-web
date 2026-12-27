import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import test from "node:test";
import pg from "pg";
import { createAlerts, ensureAlertsSchema, MAX_AVISOS_POR_PERSONA, MAX_CORREOS_DE_CONFIRMACION, normalizeAlert, normalizeEmail, normalizeSeen } from "../alerts.js";

const ejecuta = promisify(execFile);
const base = { email: "ana@example.test", kind: "busqueda", criteria: "tipo=piso", label: "Piso", seen: { a: 100 }, privacy_version: "v1" };

test("un aviso mal formado no se guarda", () => {
  assert.equal(normalizeEmail("  Ana@Example.TEST "), "ana@example.test");
  for (const malo of ["", "ana", "ana@x", "a b@x.es", "ana@x.es\nBcc: otro@x.es", "<ana@x.es>", "a@x.es,b@x.es"]) assert.equal(normalizeEmail(malo), "");
  assert.ok(normalizeAlert(base));
  for (const cambio of [{ email: "no" }, { kind: "otro" }, { label: "" }, { seen: null }, { seen: { a: "x" } }, { privacy_version: "" }]) {
    assert.equal(normalizeAlert({ ...base, ...cambio }), null, JSON.stringify(cambio));
  }
  assert.equal(normalizeSeen({ "../x": 1 }), null);
});

test("ciclo de vida de los avisos en PostgreSQL", async (t) => {
  const bin = (n) => (process.env.POSTGRES_BIN ? path.join(process.env.POSTGRES_BIN, n) : execFileSync("sh", ["-c", `command -v ${n}`], { encoding: "utf8" }).trim());
  let root; let pool; let para = async () => {};
  try {
    root = await mkdtemp(path.join(os.tmpdir(), "verifika2-avisos-pg-"));
    const servidor = net.createServer();
    await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
    const { port } = servidor.address();
    await new Promise((ok) => servidor.close(ok));
    const data = path.join(root, "data");
    await ejecuta(bin("initdb"), ["-D", data, "-U", "postgres", "--auth=trust", "--encoding=UTF8", "--no-locale"]);
    await ejecuta(bin("pg_ctl"), ["-D", data, "-l", path.join(root, "log"), "-o", `-F -p ${port} -h 127.0.0.1 -k ${root}`, "-w", "start"]);
    para = () => ejecuta(bin("pg_ctl"), ["-D", data, "-m", "fast", "-w", "stop"]);
    pool = new pg.Pool({ connectionString: `postgres://postgres@127.0.0.1:${port}/postgres` });
    await ensureAlertsSchema(pool);
  } catch (error) {
    if (root) await rm(root, { recursive: true, force: true });
    if (process.env.REQUIRE_POSTGRES_INTEGRATION === "1") throw error;
    t.skip(`PostgreSQL local no disponible: ${error.message}`);
    return;
  }
  pool.on("error", () => {}); // Al cortar conexiones o parar PostgreSQL, el pool avisa por aquí.
  const avisos = createAlerts(pool);
  const crea = (cambio = {}) => avisos.create(normalizeAlert({ ...base, ...cambio }));
  const cuenta = async () => (await pool.query("select (select count(*) from portal_alert_people)::int as p, (select count(*) from portal_alerts)::int as a")).rows[0];

  try {
    await t.test("sin confirmar no se envía nada", async () => {
      const { send, id, token } = await crea();
      assert.equal(send, true);
      assert.deepEqual(await avisos.due(0), []);
      assert.equal(await avisos.confirm("x".repeat(32), id), false, "hace falta el enlace del correo");
      assert.equal(await avisos.confirm(token, id), true);
      const [ana] = await avisos.due(0);
      assert.equal(ana.email, "ana@example.test");
      assert.deepEqual(ana.alerts[0].seen, { a: 100 });
      assert.equal((await crea()).reason, "already_active");
    });

    await t.test("nadie puede llenar el buzón de otro", async () => {
      assert.equal((await crea({ criteria: "tipo=casa" })).send, true);
      assert.equal((await crea({ criteria: "tipo=casa" })).reason, "recently_sent");
      const muchos = await Promise.all(Array.from({ length: 12 }, (_, n) => crea({ email: "luis@example.test", criteria: `hab=${n}` })));
      assert.equal(muchos.filter((r) => r.send).length, MAX_CORREOS_DE_CONFIRMACION);
      await pool.query("update portal_alerts set confirmation_sent_at = now() - interval '2 days'");
      const luis = (await pool.query("select id from portal_alert_people where email = 'luis@example.test'")).rows[0].id;
      await pool.query("insert into portal_alerts(person_id, kind, criteria, label, privacy_version, confirmation_sent_at) select $1, 'busqueda', 'x' || n, 'x', 'v1', now() - interval '2 days' from generate_series(1, $2::int) n", [luis, MAX_AVISOS_POR_PERSONA - MAX_CORREOS_DE_CONFIRMACION]);
      assert.equal((await crea({ email: "luis@example.test", criteria: "uno-mas" })).reason, "too_many");
    });

    await t.test("dos procesos a la vez: solo uno se queda el envío, y se puede deshacer", async () => {
      const [ana] = await avisos.due(0);
      const toma = { personId: ana.id, version: ana.version, seen: { [ana.alerts[0].id]: { a: 100, b: 90 } }, sent: true, lastSentAt: null };
      const tomas = await Promise.all([avisos.claim(toma), avisos.claim(toma)]);
      assert.deepEqual(tomas.sort(), [false, true]);
      assert.deepEqual(await avisos.due(20), [], "como mucho un correo al día");
      assert.equal(await avisos.claim({ ...toma, version: ana.version + 1, seen: { [ana.alerts[0].id]: { a: 100 } }, sent: false }), true);
      assert.deepEqual((await avisos.due(20))[0].alerts[0].seen, { a: 100 });
    });

    await t.test("el resumen solo enseña el correo de quien lo aceptó", async () => {
      const eva = await crea({ email: "eva@example.test", agency_contact: true });
      await avisos.confirm(eva.token, eva.id);
      assert.deepEqual((await avisos.summary()).contactos, [], "quien pide el aviso no puede aceptar por quien recibe el correo");
      await avisos.confirm(eva.token, eva.id, true);
      const r = await avisos.summary();
      assert.equal(r.personas, 2);
      assert.deepEqual(r.contactos.map((c) => c.email), ["eva@example.test"]);
      assert.equal(JSON.stringify(r).includes("ana@example.test"), false);
      assert.equal(await avisos.withdrawContact("x".repeat(32)), false);
      assert.equal(await avisos.withdrawContact(eva.token), true);
      assert.deepEqual((await avisos.summary()).contactos, [], "el permiso se retira sin perder el aviso");
      assert.equal((await avisos.list(eva.token)).alerts.length, 1);
    });

    await t.test("si PostgreSQL corta la conexión a medias, falla ese aviso y nada más", async () => {
      // Un bloqueo deja la transacción esperando, para poder cortarla justo ahí.
      const bloqueo = await pool.connect();
      await bloqueo.query("begin; lock table portal_alert_people in access exclusive mode");
      const alta = assert.rejects(crea({ email: "corte@example.test" }));
      let cortadas = 0;
      for (let i = 0; i < 50 && !cortadas; i += 1) {
        await new Promise((ok) => setTimeout(ok, 50));
        cortadas = (await bloqueo.query("select pg_terminate_backend(pid) from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()")).rowCount;
      }
      assert.equal(cortadas, 1);
      await alta;
      await bloqueo.query("rollback");
      bloqueo.release();
      assert.equal((await crea({ email: "corte@example.test" })).send, true, "el siguiente funciona");
      await pool.query("delete from portal_alert_people where email = 'corte@example.test'");
    });

    await t.test("la baja borra a la persona, y lo viejo caduca", async () => {
      const [ana, eva] = await avisos.due(0);
      assert.equal(await avisos.remove(ana.token, eva.alerts[0].id), true);
      assert.equal((await avisos.list(eva.token)).alerts.length, 1, "con mi enlace no se toca lo de otro");
      assert.equal(await avisos.remove(ana.token), true);
      assert.equal(await avisos.list(ana.token), null);
      assert.equal(await avisos.remove(eva.token, eva.alerts[0].id), true);
      assert.equal(await avisos.list(eva.token), null, "sin avisos no queda su correo");
      const pendiente = await crea({ email: "noe@example.test" });
      assert.equal(await avisos.discard(pendiente.id), true);
      assert.equal(await avisos.list(pendiente.token), null);
      await pool.query("update portal_alerts set confirmation_sent_at = now() - interval '8 days'");
      await avisos.purge();
      assert.deepEqual(await cuenta(), { p: 0, a: 0 });
    });
  } finally {
    await pool.end();
    await para();
    await rm(root, { recursive: true, force: true });
  }
});
