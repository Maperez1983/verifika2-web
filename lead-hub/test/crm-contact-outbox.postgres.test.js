import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import test from "node:test";
import pg from "pg";
import { createPostgresContactOutboxStore } from "../crm-contact-outbox.js";

const execFileAsync = promisify(execFile);
const { Pool } = pg;
const here = path.dirname(fileURLToPath(import.meta.url));
const hubRoot = path.resolve(here, "..");
const workerPath = path.resolve(here, "..", "test-support", "outbox-worker.js");

function findBinary(name) {
  if (process.env.POSTGRES_BIN) return path.join(process.env.POSTGRES_BIN, name);
  return execFileSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).trim();
}

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startPostgres() {
  const initdb = findBinary("initdb");
  const pgCtl = findBinary("pg_ctl");
  const root = await mkdtemp(path.join(os.tmpdir(), "verifika2-outbox-pg-"));
  const data = path.join(root, "data");
  const log = path.join(root, "postgres.log");
  const port = await unusedPort();
  await execFileAsync(initdb, ["-D", data, "-U", "postgres", "--auth=trust", "--encoding=UTF8", "--no-locale"]);
  await execFileAsync(pgCtl, ["-D", data, "-l", log, "-o", `-F -p ${port} -h 127.0.0.1`, "-w", "start"]);
  const databaseUrl = `postgres://postgres@127.0.0.1:${port}/postgres`;
  return {
    root,
    databaseUrl,
    async stop() {
      try {
        await execFileAsync(pgCtl, ["-D", data, "-m", "fast", "-w", "stop"]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
    async diagnostics() {
      return readFile(log, "utf8").catch(() => "");
    },
  };
}

async function createOutboxSchema(pool) {
  await pool.query(`
    create table public.crm_contact_outbox (
      id bigserial primary key,
      external_event_id text not null unique,
      payload jsonb not null,
      status text not null default 'pending',
      attempts integer not null default 0,
      last_attempt_at timestamptz,
      next_attempt_at timestamptz,
      last_error_code text,
      crm_status_code integer,
      delivered_at timestamptz,
      dlq_alerted_at timestamptz,
      dlq_alert_claimed_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
  `);
}

async function runWorker(action, databaseUrl, endpoint = "") {
  const child = spawn(process.execPath, [workerPath, action, databaseUrl, endpoint], {
    cwd: hubRoot,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => { stdout += chunk; });
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  assert.equal(code, 0, `worker failed: ${stderr}`);
  return JSON.parse(stdout.trim());
}

async function startHttpServer(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function waitForHub(child, baseUrl) {
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode != null) throw new Error(`hub exited ${child.exitCode}: ${stderr}`);
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`hub did not become healthy: ${stderr}`);
}

async function stopChild(child) {
  if (child.exitCode == null && child.signalCode == null) {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
  }
  assert.notEqual(child.signalCode, null, "el proceso Hub debe quedar detenido al limpiar el smoke");
}

test("PostgreSQL real: concurrencia, ACK perdido, DLQ, TTL y smoke HTTP", { timeout: 120_000 }, async (t) => {
  let postgres;
  try {
    postgres = await startPostgres();
  } catch (error) {
    if (process.env.REQUIRE_POSTGRES_INTEGRATION === "1") throw error;
    t.skip(`PostgreSQL local no disponible: ${error.message}`);
    return;
  }
  const pool = new Pool({ connectionString: postgres.databaseUrl, ssl: false });

  try {
    await createOutboxSchema(pool);

    await t.test("dos procesos realizan un solo claim y una sola entrega", async () => {
      const eventId = "10000000-0000-4000-8000-000000000001";
      let requests = 0;
      const crm = await startHttpServer((_req, res) => {
        requests += 1;
        setTimeout(() => { res.writeHead(200).end("ok"); }, 150);
      });
      try {
        await pool.query("insert into public.crm_contact_outbox(external_event_id,payload) values($1,$2::jsonb)", [eventId, JSON.stringify({ external_event_id: eventId, email: "unique@example.test" })]);
        const results = await Promise.all([
          runWorker("retry", postgres.databaseUrl, crm.url),
          runWorker("retry", postgres.databaseUrl, crm.url),
        ]);
        assert.equal(requests, 1);
        assert.equal(results.flat().filter((item) => item.status === "delivered").length, 1);
        const row = (await pool.query("select status,attempts,payload from public.crm_contact_outbox where external_event_id=$1", [eventId])).rows[0];
        assert.deepEqual(row, { status: "delivered", attempts: 1, payload: {} });
      } finally {
        await crm.close();
      }
    });

    await t.test("ACK perdido se reintenta con el mismo UUID y un solo efecto", async () => {
      const eventId = "20000000-0000-4000-8000-000000000002";
      const effects = new Set();
      let requests = 0;
      const crm = await startHttpServer((req, res) => {
        let body = "";
        req.on("data", (chunk) => { body += chunk; });
        req.on("end", () => {
          requests += 1;
          effects.add(JSON.parse(body).external_event_id);
          if (requests === 1) req.socket.destroy();
          else res.writeHead(200).end("duplicate acknowledged");
        });
      });
      try {
        await pool.query("insert into public.crm_contact_outbox(external_event_id,payload) values($1,$2::jsonb)", [eventId, JSON.stringify({ external_event_id: eventId, email: "ack@example.test" })]);
        const first = await runWorker("retry", postgres.databaseUrl, crm.url);
        assert.equal(first[0].status, "retry");
        const waiting = (await pool.query("select status,next_attempt_at>now() as backoff from public.crm_contact_outbox where external_event_id=$1", [eventId])).rows[0];
        assert.deepEqual(waiting, { status: "retry", backoff: true });
        await pool.query("update public.crm_contact_outbox set next_attempt_at=now() where external_event_id=$1", [eventId]);
        const retryResults = await Promise.all([
          runWorker("retry", postgres.databaseUrl, crm.url),
          runWorker("retry", postgres.databaseUrl, crm.url),
        ]);
        assert.equal(retryResults.flat().filter((item) => item.status === "delivered").length, 1);
        assert.equal(requests, 2);
        assert.equal(effects.size, 1);
        const row = (await pool.query("select status,attempts,payload from public.crm_contact_outbox where external_event_id=$1", [eventId])).rows[0];
        assert.deepEqual(row, { status: "delivered", attempts: 2, payload: {} });
      } finally {
        await crm.close();
      }
    });

    await t.test("el lease persistente de alertas DLQ evita notificaciones duplicadas", async () => {
      const eventId = "30000000-0000-4000-8000-000000000003";
      await pool.query("insert into public.crm_contact_outbox(external_event_id,payload,status) values($1,$2::jsonb,'dead_letter')", [eventId, JSON.stringify({ email: "dlq@example.test" })]);
      const results = await Promise.all([
        runWorker("alert", postgres.databaseUrl),
        runWorker("alert", postgres.databaseUrl),
      ]);
      assert.equal(results.reduce((sum, item) => sum + item.alerted, 0), 1);
      const row = (await pool.query("select dlq_alerted_at is not null as alerted,dlq_alert_claimed_at from public.crm_contact_outbox where external_event_id=$1", [eventId])).rows[0];
      assert.deepEqual(row, { alerted: true, dlq_alert_claimed_at: null });
    });

    await t.test("TTL conserva claims vivos y anonimiza solo trabajo recuperable obsoleto", async () => {
      const liveId = "40000000-0000-4000-8000-000000000004";
      const staleId = "50000000-0000-4000-8000-000000000005";
      await pool.query(`insert into public.crm_contact_outbox(external_event_id,payload,status,created_at,last_attempt_at) values
        ($1,$3::jsonb,'processing',now()-interval '2 hours',now()-interval '9 minutes'),
        ($2,$4::jsonb,'processing',now()-interval '2 hours',now()-interval '11 minutes')`,
      [liveId, staleId, JSON.stringify({ email: "live@example.test" }), JSON.stringify({ email: "stale@example.test" })]);
      const purged = await createPostgresContactOutboxStore(pool).purgeExpired(1, 1);
      assert.equal(purged.retry, 1);
      const rows = (await pool.query("select external_event_id,status,payload from public.crm_contact_outbox where external_event_id=any($1::text[]) order by external_event_id", [[liveId, staleId]])).rows;
      assert.deepEqual(rows, [
        { external_event_id: liveId, status: "processing", payload: { email: "live@example.test" } },
        { external_event_id: staleId, status: "expired", payload: {} },
      ]);
    });

    await t.test("smoke real distingue worker inactivo/activo y protege métricas sin crear leads", async () => {
      const processes = [];
      try {
        for (const scenario of [
          { workerInterval: "0", readyStatus: 503, configured: false },
          { workerInterval: "60000", readyStatus: 200, configured: true },
        ]) {
          const port = await unusedPort();
          const child = spawn(process.execPath, [path.join(hubRoot, "server.js")], {
            cwd: hubRoot,
            env: {
              ...process.env,
              PORT: String(port),
              DATABASE_URL: postgres.databaseUrl,
              DATABASE_SSL_MODE: "disable",
              HUB_TOKEN: "integration-only-token",
              CRM_CONTACT_ENDPOINT: "http://127.0.0.1:9/not-called",
              CRM_OUTBOX_WORKER_INTERVAL_MS: scenario.workerInterval,
            },
            stdio: ["ignore", "pipe", "pipe"],
          });
          processes.push(child);
          const baseUrl = `http://127.0.0.1:${port}`;
          await waitForHub(child, baseUrl);
          const health = await fetch(`${baseUrl}/healthz`);
          assert.equal(health.status, 200);
          assert.deepEqual(await health.json(), { ok: true });
          const ready = await fetch(`${baseUrl}/readyz`);
          assert.equal(ready.status, scenario.readyStatus);
          const readiness = await ready.json();
          assert.deepEqual(
            { ok: readiness.ok, configured: readiness.configured, database: readiness.database },
            { ok: scenario.configured, configured: scenario.configured, database: true },
          );
          const metrics = await fetch(`${baseUrl}/v1/crm-contacts/metrics`);
          assert.equal(metrics.status, 401);
          assert.equal((await metrics.json()).error, "unauthorized");
        }
      } finally {
        await Promise.all(processes.map(stopChild));
      }
      assert.equal(processes.length, 2);
      assert.ok(processes.every((child) => child.signalCode === "SIGTERM"));
    });
  } catch (error) {
    error.message += `\nPostgreSQL log:\n${await postgres.diagnostics()}`;
    throw error;
  } finally {
    await pool.end();
    const root = postgres.root;
    await postgres.stop();
    await assert.rejects(access(root));
  }
});
