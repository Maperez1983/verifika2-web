const RETRYABLE_STATUS = new Set([408, 409, 425, 429]);

export function parseBoundedNumber(value, fallback, { min, max }) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function classifyDeliveryError(error) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return { code: "timeout", retryable: true };
  const status = Number(error?.status || 0);
  if (status >= 500) return { code: "http_5xx", retryable: true, status };
  if (RETRYABLE_STATUS.has(status)) return { code: `http_${status}`, retryable: true, status };
  if (status >= 400) return { code: "http_4xx", retryable: false, status };
  return { code: "network_error", retryable: true };
}

export function createPostgresContactOutboxStore(pool) {
  return {
    async enqueue(eventId, payload) {
      const result = await pool.query(`insert into public.crm_contact_outbox(external_event_id, payload) values ($1,$2::jsonb) on conflict (external_event_id) do nothing returning *;`, [eventId, JSON.stringify(payload)]);
      if (result.rows[0]) return { row: result.rows[0], replay: false };
      const existing = await pool.query("select * from public.crm_contact_outbox where external_event_id=$1 limit 1;", [eventId]);
      return { row: existing.rows[0], replay: true };
    },
    async claim(eventId) {
      const result = await pool.query(`update public.crm_contact_outbox set status='processing',attempts=attempts+1,last_attempt_at=now(),updated_at=now() where external_event_id=$1 and (status in ('pending','retry') or (status='processing' and last_attempt_at<now()-interval '10 minutes')) returning *;`, [eventId]);
      return result.rows[0] || null;
    },
    async markDelivered(eventId, statusCode) {
      await pool.query(`update public.crm_contact_outbox set status='delivered',payload='{}'::jsonb,delivered_at=now(),next_attempt_at=null,last_error_code=null,crm_status_code=$2,updated_at=now() where external_event_id=$1;`, [eventId, statusCode]);
    },
    async markFailed(eventId, { status, code, statusCode, delaySeconds }) {
      await pool.query(`update public.crm_contact_outbox set status=$2,last_error_code=$3,crm_status_code=$4,next_attempt_at=case when $2='retry' then now()+($5*interval '1 second') else null end,updated_at=now() where external_event_id=$1;`, [eventId, status, code, statusCode || null, delaySeconds]);
    },
    async due(limit) {
      const result = await pool.query(`select external_event_id from public.crm_contact_outbox where (status in ('pending','retry') and (next_attempt_at is null or next_attempt_at<=now())) or (status='processing' and last_attempt_at<now()-interval '10 minutes') order by created_at asc limit $1;`, [limit]);
      return result.rows.map((row) => row.external_event_id);
    },
    async requeueDeadLetter(eventId) {
      const result = await pool.query(`update public.crm_contact_outbox set status='retry',attempts=0,next_attempt_at=now(),last_error_code=null,crm_status_code=null,updated_at=now() where external_event_id=$1 and status='dead_letter' returning *;`, [eventId]);
      return result.rows[0] || null;
    },
    async status() {
      const counts = await pool.query(`select status,count(*)::int as count from public.crm_contact_outbox group by status;`);
      const failures = await pool.query(`select external_event_id,status,attempts,last_error_code,crm_status_code,created_at,last_attempt_at,next_attempt_at from public.crm_contact_outbox where status in ('retry','dead_letter') order by updated_at desc limit 25;`);
      return { counts: counts.rows, failures: failures.rows };
    },
  };
}

export function createContactOutbox({ store, endpoint, token, fetchImpl = fetch, maxAttempts = 5, retryBaseSeconds = 60 }) {
  async function deliver(eventId) {
    const row = await store.claim(eventId);
    if (!row) return { accepted: true, status: "unchanged" };
    if (!endpoint) {
      await store.markFailed(eventId, { status: "dead_letter", code: "configuration_error", delaySeconds: 0 });
      return { accepted: true, status: "dead_letter" };
    }
    try {
      const response = await fetchImpl(endpoint, { method: "POST", signal: AbortSignal.timeout(8_000), headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(row.payload) });
      if (!response.ok) { const error = new Error("crm_delivery_failed"); error.status = response.status; throw error; }
      await store.markDelivered(eventId, response.status);
      return { accepted: true, status: "delivered" };
    } catch (error) {
      const failure = classifyDeliveryError(error);
      const dead = !failure.retryable || row.attempts >= maxAttempts;
      const delaySeconds = Math.min(604800, retryBaseSeconds * (2 ** Math.max(0, row.attempts - 1)));
      await store.markFailed(eventId, { status: dead ? "dead_letter" : "retry", code: failure.code, statusCode: failure.status, delaySeconds });
      return { accepted: true, status: dead ? "dead_letter" : "retry" };
    }
  }
  return {
    async enqueue(eventId, payload) {
      const inserted = await store.enqueue(eventId, payload);
      if (inserted.replay && inserted.row?.status === "delivered") return { accepted: true, status: "delivered", replay: true };
      return { ...(await deliver(eventId)), replay: inserted.replay };
    },
    deliver,
    async retryDue(limit = 25) {
      const ids = await store.due(Math.max(1, Math.min(100, Number(limit) || 25)));
      const results = [];
      for (const eventId of ids) results.push({ eventId, ...(await deliver(eventId)) });
      return results;
    },
    async replayDeadLetter(eventId) {
      const row = await store.requeueDeadLetter(eventId);
      if (!row) return { accepted: false, status: "not_dead_letter" };
      return deliver(eventId);
    },
    status: () => store.status(),
  };
}
