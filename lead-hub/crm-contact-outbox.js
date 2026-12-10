const RETRYABLE_STATUS = new Set([408, 409, 425, 429]);
const UUID_V4_RFC_4122 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function normalizeExternalEventId(value) {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  return UUID_V4_RFC_4122.test(normalized) ? normalized : "";
}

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
  // 401/403 es la llave entre hub y CRM mal puesta, no un contacto malo: el 10-12-2026
  // un comprador real habría ido derecho a dead letter. Se reintenta hasta que se
  // arregle la configuración (o caduque por TTL), sin agotar los intentos.
  if (status === 401 || status === 403) return { code: "http_auth", retryable: true, status, waitsForConfig: true };
  if (status >= 400) return { code: "http_4xx", retryable: false, status };
  return { code: "network_error", retryable: true };
}

export function buildOperationalSnapshot(stats = {}, config = {}) {
  const delivered = Number(stats.delivered_24h || 0);
  const deadLetter = Number(stats.dead_letter_24h || 0);
  const attempted = delivered + deadLetter;
  const successRate = attempted ? delivered / attempted : null;
  const oldestPendingSeconds = stats.oldest_pending_seconds == null ? null : Math.max(0, Number(stats.oldest_pending_seconds));
  const successRateTarget = Number(config.successRateTarget ?? 0.99);
  const maxPendingSeconds = Number(config.maxPendingSeconds ?? 300);
  return {
    counts: {
      pending: Number(stats.pending || 0), retry: Number(stats.retry || 0), processing: Number(stats.processing || 0),
      dead_letter: Number(stats.dead_letter || 0), delivered: Number(stats.delivered || 0), expired: Number(stats.expired || 0),
    },
    last_success_at: stats.last_success_at || null,
    oldest_pending_seconds: oldestPendingSeconds,
    window_24h: { delivered, dead_letter: deadLetter, success_rate: successRate },
    slo: {
      success_rate_target: successRateTarget,
      max_pending_seconds: maxPendingSeconds,
      success_rate_breached: successRate !== null && successRate < successRateTarget,
      pending_age_breached: oldestPendingSeconds !== null && oldestPendingSeconds > maxPendingSeconds,
    },
  };
}

export function buildDlqAlertMessage(count) {
  return `[lead-hub] CRM contact outbox DLQ: ${Math.max(0, Number(count) || 0)} evento(s) nuevo(s). Revisa /v1/crm-contacts/metrics.`;
}

export function isOutboxReady({ databaseUrl, endpoint, workerIntervalMs }) {
  return Boolean(databaseUrl && endpoint && Number(workerIntervalMs) > 0);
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
      const result = await pool.query(`update public.crm_contact_outbox set status='processing',attempts=attempts+1,last_attempt_at=now(),updated_at=now() where external_event_id=$1 and (status='pending' or (status='retry' and (next_attempt_at is null or next_attempt_at<=now())) or (status='processing' and last_attempt_at<now()-interval '10 minutes')) returning *;`, [eventId]);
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
    async requeueAuthDeadLetters() {
      // Los que se tiraron por un 401/403 antes de que eso se reintentara.
      const result = await pool.query(`update public.crm_contact_outbox set status='retry',next_attempt_at=now(),last_error_code=null,dlq_alerted_at=null,dlq_alert_claimed_at=null,updated_at=now() where status='dead_letter' and crm_status_code in (401,403) returning external_event_id;`);
      return result.rows.length;
    },
    async requeueDeadLetter(eventId) {
      const result = await pool.query(`update public.crm_contact_outbox set status='retry',attempts=0,next_attempt_at=now(),last_error_code=null,crm_status_code=null,dlq_alerted_at=null,dlq_alert_claimed_at=null,updated_at=now() where external_event_id=$1 and status='dead_letter' returning *;`, [eventId]);
      return result.rows[0] || null;
    },
    async status() {
      const counts = await pool.query(`select status,count(*)::int as count from public.crm_contact_outbox group by status;`);
      const failures = await pool.query(`select external_event_id,status,attempts,last_error_code,crm_status_code,created_at,last_attempt_at,next_attempt_at from public.crm_contact_outbox where status in ('retry','dead_letter') order by updated_at desc limit 25;`);
      return { counts: counts.rows, failures: failures.rows };
    },
    async purgeExpired(retryTtlHours, deadLetterTtlHours) {
      const retry = await pool.query(`update public.crm_contact_outbox set status='expired',payload='{}'::jsonb,next_attempt_at=null,last_error_code='payload_expired',updated_at=now() where (status in ('pending','retry') or (status='processing' and last_attempt_at<now()-interval '10 minutes')) and created_at<now()-($1*interval '1 hour') returning id;`, [retryTtlHours]);
      const deadLetter = await pool.query(`update public.crm_contact_outbox set status='expired',payload='{}'::jsonb,next_attempt_at=null,last_error_code='payload_expired',updated_at=now() where status='dead_letter' and created_at<now()-($1*interval '1 hour') returning id;`, [deadLetterTtlHours]);
      return { retry: retry.rowCount || 0, dead_letter: deadLetter.rowCount || 0 };
    },
    async operationalStats() {
      const result = await pool.query(`select
        count(*) filter (where status='pending')::int as pending,
        count(*) filter (where status='retry')::int as retry,
        count(*) filter (where status='processing')::int as processing,
        count(*) filter (where status='dead_letter')::int as dead_letter,
        count(*) filter (where status='delivered')::int as delivered,
        count(*) filter (where status='expired')::int as expired,
        max(delivered_at) as last_success_at,
        extract(epoch from (now()-min(created_at) filter (where status in ('pending','retry','processing'))))::bigint as oldest_pending_seconds,
        count(*) filter (where status='delivered' and delivered_at>=now()-interval '24 hours')::int as delivered_24h,
        count(*) filter (where status='dead_letter' and updated_at>=now()-interval '24 hours')::int as dead_letter_24h
        from public.crm_contact_outbox;`);
      return result.rows[0] || {};
    },
    async claimDlqAlerts(limit = 100) {
      const result = await pool.query(`with candidates as (
        select id from public.crm_contact_outbox
        where status='dead_letter' and dlq_alerted_at is null
          and (dlq_alert_claimed_at is null or dlq_alert_claimed_at<now()-interval '10 minutes')
        order by updated_at asc limit $1 for update skip locked
      ) update public.crm_contact_outbox o set dlq_alert_claimed_at=now()
        from candidates where o.id=candidates.id returning o.id;`, [limit]);
      return result.rows.map((row) => row.id);
    },
    async markDlqAlerted(ids) {
      if (!ids.length) return;
      await pool.query(`update public.crm_contact_outbox set dlq_alerted_at=now(),dlq_alert_claimed_at=null where id=any($1::bigint[]) and status='dead_letter';`, [ids]);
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
      const dead = !failure.retryable || (row.attempts >= maxAttempts && !failure.waitsForConfig);
      const delaySeconds = Math.min(failure.waitsForConfig ? 3600 : 604800, retryBaseSeconds * (2 ** Math.max(0, row.attempts - 1)));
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
    requeueAuthDeadLetters: () => (store.requeueAuthDeadLetters ? store.requeueAuthDeadLetters() : 0),
    async replayDeadLetter(eventId) {
      const row = await store.requeueDeadLetter(eventId);
      if (!row) return { accepted: false, status: "not_dead_letter" };
      return deliver(eventId);
    },
    status: () => store.status(),
    purgeExpired: (retryTtlHours, deadLetterTtlHours) => store.purgeExpired(retryTtlHours, deadLetterTtlHours),
    operationalStats: () => store.operationalStats(),
    async alertDeadLetters(notify, limit = 100) {
      const ids = await store.claimDlqAlerts(Math.max(1, Math.min(100, Number(limit) || 100)));
      if (!ids.length) return { alerted: 0 };
      await notify(buildDlqAlertMessage(ids.length));
      await store.markDlqAlerted(ids);
      return { alerted: ids.length };
    },
  };
}
