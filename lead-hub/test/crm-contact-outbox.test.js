import assert from "node:assert/strict";
import test from "node:test";
import { createContactOutbox } from "../crm-contact-outbox.js";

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
    async markDelivered(eventId, statusCode) { Object.assign(rows.get(eventId), { status: "delivered", statusCode }); },
    async markFailed(eventId, failure) { Object.assign(rows.get(eventId), failure); },
    async due() { return [...rows.values()].filter((row) => ["pending", "retry"].includes(row.status)).map((row) => row.external_event_id); },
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
  assert.equal((await outbox.enqueue(eventId, { external_event_id: eventId })).status, "retry");
  const replay = await outbox.enqueue(eventId, { external_event_id: eventId, email: "changed@example.test" });
  assert.equal(replay.replay, true);
  assert.equal(replay.status, "delivered");
  assert.equal(calls, 2);
  assert.equal(store.rows.get(eventId).payload.email, undefined);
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
