import assert from "node:assert/strict";
import test from "node:test";
import { createContactOutbox, parseBoundedNumber } from "../crm-contact-outbox.js";

function memoryStore() {
  const rows = new Map();
  return {
    rows,
    async enqueue(eventId, payload) {
      const current = rows.get(eventId);
      if (current) return { row: current, replay: true };
      const row = { external_event_id: eventId, payload, status: "pending", attempts: 0 };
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
      Object.assign(row, { status: "retry", attempts: 0, code: null });
      return row;
    },
    async status() { return {}; },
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
