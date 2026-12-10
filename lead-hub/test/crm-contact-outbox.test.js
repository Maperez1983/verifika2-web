import assert from "node:assert/strict";
import test from "node:test";
import { buildOperationalSnapshot, createContactOutbox, isOutboxReady, normalizeExternalEventId, parseBoundedNumber } from "../crm-contact-outbox.js";

function memoryStore() {
  const rows = new Map();
  return {
    rows,
    async enqueue(eventId, payload) {
      const current = rows.get(eventId);
      if (current) return { row: current, replay: true };
      const row = { id: rows.size + 1, external_event_id: eventId, payload, status: "pending", attempts: 0, created_at: new Date() };
      rows.set(eventId, row);
      return { row, replay: false };
    },
    async claim(eventId) {
      const row = rows.get(eventId);
      if (!row || !["pending", "retry"].includes(row.status)) return null;
      row.status = "processing";
      row.attempts += 1;
      return { ...row };
    },
    async markDelivered(eventId, statusCode) { Object.assign(rows.get(eventId), { status: "delivered", statusCode, payload: {} }); },
    async markFailed(eventId, failure) { Object.assign(rows.get(eventId), failure); },
    async due() { return [...rows.values()].filter((row) => ["pending", "retry"].includes(row.status)).map((row) => row.external_event_id); },
    async requeueDeadLetter(eventId) {
      const row = rows.get(eventId);
      if (!row || row.status !== "dead_letter") return null;
      Object.assign(row, { status: "retry", attempts: 0, code: null, dlq_alerted_at: null, dlq_alert_claimed_at: null });
      return row;
    },
    async status() { return {}; },
    async purgeExpired(retryTtlHours, deadLetterTtlHours) {
      const now = Date.now();
      const purged = { retry: 0, dead_letter: 0 };
      for (const row of rows.values()) {
        const ageHours = (now - row.created_at.getTime()) / 3_600_000;
        const processingStale = row.status === "processing" && row.last_attempt_at && now - row.last_attempt_at.getTime() > 10 * 60_000;
        const bucket = row.status === "dead_letter" ? "dead_letter" : (["pending", "retry"].includes(row.status) || processingStale) ? "retry" : null;
        const ttl = bucket === "dead_letter" ? deadLetterTtlHours : retryTtlHours;
        if (bucket && ageHours > ttl) { row.status = "expired"; row.payload = {}; row.code = "payload_expired"; purged[bucket] += 1; }
      }
      return purged;
    },
    async operationalStats() { return {}; },
    async claimDlqAlerts(limit = 100) {
      const now = Date.now();
      const claimed = [...rows.values()].filter((row) => row.status === "dead_letter" && !row.dlq_alerted_at && (!row.dlq_alert_claimed_at || now - row.dlq_alert_claimed_at.getTime() > 10 * 60_000)).slice(0, limit);
      for (const row of claimed) row.dlq_alert_claimed_at = new Date(now);
      return claimed.map((row) => row.id);
    },
    async markDlqAlerted(ids) { for (const row of rows.values()) if (ids.includes(row.id) && row.status === "dead_letter") Object.assign(row, { dlq_alerted_at: new Date(), dlq_alert_claimed_at: null }); },
  };
}

const eventId = "123e4567-e89b-12d3-a456-426614174000";

test("timeout persists the event and schedules a retry without response data", async () => {
  const store = memoryStore();
  const outbox = createContactOutbox({ store, endpoint: "https://crm.test/api/portal_contacto", fetchImpl: async () => { const error = new Error("secret response"); error.name = "TimeoutError"; throw error; } });
  const result = await outbox.enqueue(eventId, { external_event_id: eventId, email: "person@example.test" });
  assert.equal(result.status, "retry");
  assert.equal(store.rows.get(eventId).code, "timeout");
  assert.equal(JSON.stringify(store.rows.get(eventId)).includes("secret response"), false);
});

test("5xx is retryable and replay later delivers the same external event", async () => {
  const store = memoryStore();
  let calls = 0;
  const outbox = createContactOutbox({ store, endpoint: "https://crm.test/api/portal_contacto", fetchImpl: async (_url, options) => {
    calls += 1;
    assert.equal(JSON.parse(options.body).external_event_id, eventId);
    return calls === 1 ? { ok: false, status: 503 } : { ok: true, status: 201 };
  } });
  assert.equal((await outbox.enqueue(eventId, { external_event_id: eventId, email: "person@example.test" })).status, "retry");
  const replay = await outbox.enqueue(eventId, { external_event_id: eventId, email: "changed@example.test" });
  assert.equal(replay.replay, true);
  assert.equal(replay.status, "delivered");
  assert.equal(calls, 2);
  assert.deepEqual(store.rows.get(eventId).payload, {});
});

test("lost ACK retries the same UUID as a duplicate without repeating the CRM effect", async () => {
  const store = memoryStore();
  const effects = new Set();
  let calls = 0;
  const outbox = createContactOutbox({ store, endpoint: "https://crm.test/api/portal_contacto", fetchImpl: async (_url, options) => {
    calls += 1;
    const payload = JSON.parse(options.body);
    if (!effects.has(payload.external_event_id)) {
      effects.add(payload.external_event_id);
      const error = new Error("response lost after commit");
      error.name = "TimeoutError";
      throw error;
    }
    return { ok: true, status: 200 };
  } });
  const payload = { external_event_id: eventId, email: "person@example.test" };
  assert.equal((await outbox.enqueue(eventId, payload)).status, "retry");
  assert.equal((await outbox.retryDue()).at(0).status, "delivered");
  assert.equal(calls, 2);
  assert.equal(effects.size, 1);
  assert.deepEqual(store.rows.get(eventId).payload, {});
});

test("dead letter can be explicitly requeued and delivered", async () => {
  const store = memoryStore();
  let healthy = false;
  const outbox = createContactOutbox({ store, endpoint: "https://crm.test/api/portal_contacto", maxAttempts: 1, fetchImpl: async () => healthy ? { ok: true, status: 201 } : { ok: false, status: 503 } });
  assert.equal((await outbox.enqueue(eventId, { external_event_id: eventId })).status, "dead_letter");
  healthy = true;
  assert.equal((await outbox.replayDeadLetter(eventId)).status, "delivered");
  assert.equal(store.rows.get(eventId).status, "delivered");
});

test("missing CRM endpoint goes directly to dead letter", async () => {
  const store = memoryStore();
  const outbox = createContactOutbox({ store, endpoint: "", fetchImpl: async () => { throw new Error("must not fetch"); } });
  assert.equal((await outbox.enqueue(eventId, { external_event_id: eventId })).status, "dead_letter");
  assert.equal(store.rows.get(eventId).code, "configuration_error");
});

test("numeric configuration falls back and clamps unsafe values", () => {
  assert.equal(parseBoundedNumber("NaN", 5, { min: 1, max: 100 }), 5);
  assert.equal(parseBoundedNumber("999999", 5, { min: 1, max: 100 }), 100);
  assert.equal(parseBoundedNumber("-50", 30000, { min: 0, max: 3600000 }), 0);
  assert.equal(parseBoundedNumber("Infinity", 60, { min: 1, max: 86400 }), 60);
});

test("replay of an already delivered event is idempotent", async () => {
  const store = memoryStore();
  let calls = 0;
  const outbox = createContactOutbox({ store, endpoint: "https://crm.test/api/portal_contacto", fetchImpl: async () => { calls += 1; return { ok: true, status: 200 }; } });
  await outbox.enqueue(eventId, { external_event_id: eventId });
  const replay = await outbox.enqueue(eventId, { external_event_id: eventId });
  assert.deepEqual(replay, { accepted: true, status: "delivered", replay: true });
  assert.equal(calls, 1);
});

test("expired retry payload is anonymized and cannot be delivered", async () => {
  const store = memoryStore();
  const outbox = createContactOutbox({ store, endpoint: "https://crm.test/api/portal_contacto" });
  await store.enqueue(eventId, { email: "private@example.test" });
  Object.assign(store.rows.get(eventId), { status: "retry", created_at: new Date(Date.now() - 8 * 24 * 3_600_000) });
  assert.deepEqual(await outbox.purgeExpired(168, 720), { retry: 1, dead_letter: 0 });
  assert.equal(store.rows.get(eventId).status, "expired");
  assert.equal(JSON.stringify(store.rows.get(eventId).payload).includes("private@example.test"), false);
  assert.equal((await outbox.deliver(eventId)).status, "unchanged");
});

test("expired dead letter payload is anonymized while recent rows are retained", async () => {
  const store = memoryStore();
  const oldId = eventId;
  const recentId = "223e4567-e89b-12d3-a456-426614174000";
  await store.enqueue(oldId, { phone: "+34123456789" });
  await store.enqueue(recentId, { email: "recent@example.test" });
  Object.assign(store.rows.get(oldId), { status: "dead_letter", created_at: new Date(Date.now() - 31 * 24 * 3_600_000) });
  Object.assign(store.rows.get(recentId), { status: "dead_letter", created_at: new Date(Date.now() - 29 * 24 * 3_600_000) });
  assert.deepEqual(await createContactOutbox({ store, endpoint: "x" }).purgeExpired(168, 720), { retry: 0, dead_letter: 1 });
  assert.deepEqual(store.rows.get(oldId).payload, {});
  assert.equal(store.rows.get(recentId).payload.email, "recent@example.test");
});

test("purge keeps a live processing claim and expires only a stale processing claim", async () => {
  const store = memoryStore();
  const staleId = eventId;
  const liveId = "323e4567-e89b-12d3-a456-426614174000";
  await store.enqueue(staleId, { email: "stale@example.test" });
  await store.enqueue(liveId, { email: "live@example.test" });
  const old = new Date(Date.now() - 8 * 24 * 3_600_000);
  Object.assign(store.rows.get(staleId), { status: "processing", created_at: old, last_attempt_at: new Date(Date.now() - 11 * 60_000) });
  Object.assign(store.rows.get(liveId), { status: "processing", created_at: old, last_attempt_at: new Date(Date.now() - 9 * 60_000) });
  assert.deepEqual(await createContactOutbox({ store, endpoint: "x" }).purgeExpired(168, 720), { retry: 1, dead_letter: 0 });
  assert.equal(store.rows.get(staleId).status, "expired");
  assert.equal(store.rows.get(liveId).status, "processing");
  assert.equal(store.rows.get(liveId).payload.email, "live@example.test");
});

test("operational snapshot is aggregate-only and evaluates SLOs", () => {
  const snapshot = buildOperationalSnapshot({ pending: "2", retry: 1, processing: 0, dead_letter: 3, delivered: 20, expired: 4, delivered_24h: 98, dead_letter_24h: 2, oldest_pending_seconds: 420, last_success_at: "2026-12-03T10:00:00Z", email: "leak@example.test" }, { successRateTarget: 0.99, maxPendingSeconds: 300 });
  assert.equal(snapshot.window_24h.success_rate, 0.98);
  assert.equal(snapshot.slo.success_rate_breached, true);
  assert.equal(snapshot.slo.pending_age_breached, true);
  assert.equal(JSON.stringify(snapshot).includes("leak@example.test"), false);
  assert.deepEqual(Object.keys(snapshot.counts), ["pending", "retry", "processing", "dead_letter", "delivered", "expired"]);
});

test("empty operational window does not report a false success-rate breach", () => {
  const snapshot = buildOperationalSnapshot({}, { successRateTarget: 0.99, maxPendingSeconds: 300 });
  assert.equal(snapshot.window_24h.success_rate, null);
  assert.equal(snapshot.slo.success_rate_breached, false);
  assert.equal(snapshot.slo.pending_age_breached, false);
});

test("DLQ alert is aggregate-only and rows are not alerted twice", async () => {
  const store = memoryStore();
  const outbox = createContactOutbox({ store, endpoint: "x" });
  await store.enqueue(eventId, { email: "private@example.test" });
  store.rows.get(eventId).status = "dead_letter";
  let message = "";
  assert.deepEqual(await outbox.alertDeadLetters(async (value) => { message = value; }), { alerted: 1 });
  assert.equal(message.includes("private@example.test"), false);
  assert.equal(message.includes(eventId), false);
  assert.deepEqual(await outbox.alertDeadLetters(async () => {}), { alerted: 0 });
  await store.requeueDeadLetter(eventId);
  store.rows.get(eventId).status = "dead_letter";
  assert.deepEqual(await outbox.alertDeadLetters(async () => {}), { alerted: 1 });
});

test("concurrent workers atomically claim a DLQ alert once", async () => {
  const store = memoryStore();
  const outbox = createContactOutbox({ store, endpoint: "x" });
  await store.enqueue(eventId, { email: "private@example.test" });
  store.rows.get(eventId).status = "dead_letter";
  let notifications = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const first = outbox.alertDeadLetters(async () => { notifications += 1; await gate; });
  await Promise.resolve();
  const second = await outbox.alertDeadLetters(async () => { notifications += 1; });
  release();
  assert.deepEqual(await first, { alerted: 1 });
  assert.deepEqual(second, { alerted: 0 });
  assert.equal(notifications, 1);
});

test("failed notifier keeps a lease to prevent storms and retries after expiry", async () => {
  const store = memoryStore();
  const outbox = createContactOutbox({ store, endpoint: "x" });
  await store.enqueue(eventId, { email: "private@example.test" });
  store.rows.get(eventId).status = "dead_letter";
  await assert.rejects(outbox.alertDeadLetters(async () => { throw new Error("slack unavailable"); }), /slack unavailable/);
  assert.deepEqual(await outbox.alertDeadLetters(async () => { throw new Error("must not notify"); }), { alerted: 0 });
  store.rows.get(eventId).dlq_alert_claimed_at = new Date(Date.now() - 11 * 60_000);
  assert.deepEqual(await outbox.alertDeadLetters(async () => {}), { alerted: 1 });
});

test("retention and SLO configuration clamps unsafe values", () => {
  assert.equal(Math.trunc(parseBoundedNumber("NaN", 168, { min: 1, max: 8760 })), 168);
  assert.equal(Math.trunc(parseBoundedNumber("999999", 720, { min: 1, max: 8760 })), 8760);
  assert.equal(parseBoundedNumber("0.1", 0.99, { min: 0.5, max: 1 }), 0.5);
  assert.equal(Math.trunc(parseBoundedNumber("Infinity", 300, { min: 30, max: 86400 })), 300);
});

test("readiness fails when the outbox worker is disabled", () => {
  assert.equal(isOutboxReady({ databaseUrl: "postgres://db", endpoint: "https://crm.test", workerIntervalMs: 30000 }), true);
  assert.equal(isOutboxReady({ databaseUrl: "postgres://db", endpoint: "https://crm.test", workerIntervalMs: 0 }), false);
  assert.equal(isOutboxReady({ databaseUrl: "postgres://db", endpoint: "", workerIntervalMs: 30000 }), false);
});

test("external event IDs require normalized RFC 4122 UUID v4", () => {
  const valid = "123E4567-E89B-42D3-A456-426614174000";
  assert.equal(normalizeExternalEventId(`  ${valid}  `), valid.toLowerCase());
  assert.equal(normalizeExternalEventId(null), "");
  assert.equal(normalizeExternalEventId("00000000-0000-0000-0000-000000000000"), "");
  assert.equal(normalizeExternalEventId("123e4567-e89b-12d3-a456-426614174000"), "");
  assert.equal(normalizeExternalEventId("123e4567-e89b-42d3-7456-426614174000"), "");
  assert.equal(normalizeExternalEventId("not-a-uuid"), "");
});

test("401/403 waits for the key to be fixed instead of dropping the contact", async () => {
  const store = memoryStore();
  let status = 403;
  const outbox = createContactOutbox({ store, endpoint: "https://crm.test/api/portal_contacto", maxAttempts: 2, fetchImpl: async () => ({ ok: status < 400, status }) });
  await outbox.enqueue(eventId, { nombre: "Ana" });
  for (let i = 0; i < 4; i += 1) {
    assert.equal(store.rows.get(eventId).status, "retry");
    assert.equal(store.rows.get(eventId).code, "http_auth");
    await outbox.deliver(eventId);
  }
  assert.ok(store.rows.get(eventId).delaySeconds <= 3600);
  status = 200;
  assert.equal((await outbox.deliver(eventId)).status, "delivered");
});

test("contacts dropped by a 401/403 before the fix are requeued", async () => {
  const store = memoryStore();
  store.requeueAuthDeadLetters = async () => {
    let n = 0;
    for (const row of store.rows.values()) if (row.status === "dead_letter" && [401, 403].includes(row.statusCode)) { row.status = "retry"; n += 1; }
    return n;
  };
  const outbox = createContactOutbox({ store, endpoint: "https://crm.test/api/portal_contacto", fetchImpl: async () => ({ ok: true, status: 200 }) });
  await store.enqueue(eventId, { nombre: "Ana" });
  Object.assign(store.rows.get(eventId), { status: "dead_letter", statusCode: 403 });
  assert.equal(await outbox.requeueAuthDeadLetters(), 1);
  assert.equal((await outbox.retryDue())[0].status, "delivered");
});
