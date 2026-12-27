import crypto from "crypto";
import express from "express";
import { isCountable, normalizePath, normalizeSource } from "./page-events.js";
import pg from "pg";
import { buildOperationalSnapshot, createContactOutbox, createPostgresContactOutboxStore, isOutboxReady, normalizeExternalEventId, parseBoundedNumber } from "./crm-contact-outbox.js";
import { legacyContact, normalizeContact } from "./contacts.js";
import { requireHubToken } from "./auth.js";
import { avisoDeSolicitud } from "./slack-aviso.js";
import { capturaErroresAsync, codigoDeError, respondeErrores } from "./async-routes.js";
import { archivaAccesosAntiguos } from "./buyer-access.js";
import { createAlerts, ensureAlertsSchema, normalizeAlert, normalizeEmail, normalizeSeen } from "./alerts.js";

const { Pool } = pg;

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "512kb" }));
capturaErroresAsync(app);

const PORT = Number(process.env.PORT || 10000);
const DATABASE_URL = process.env.DATABASE_URL || "";
const DATABASE_SSL_MODE = (process.env.DATABASE_SSL_MODE || "require").trim().toLowerCase();
const HUB_TOKEN = process.env.HUB_TOKEN || "";
const SLACK_WEBHOOK_URL = (process.env.SLACK_WEBHOOK_URL || process.env.SLACK_WEBHOOK || "").trim();
const CRM_LEADS_ENDPOINT = process.env.CRM_LEADS_ENDPOINT || "";
const CRM_TOKEN = process.env.CRM_TOKEN || "";
const CRM_AUTH_TOKEN = CRM_TOKEN || HUB_TOKEN;
const CRM_CONTACT_ENDPOINT = process.env.CRM_CONTACT_ENDPOINT || (() => {
  try { return new URL("/api/portal_contacto", CRM_LEADS_ENDPOINT).toString(); } catch { return ""; }
})();
const CRM_OUTBOX_MAX_ATTEMPTS = Math.trunc(parseBoundedNumber(process.env.CRM_OUTBOX_MAX_ATTEMPTS, 5, { min: 1, max: 100 }));
const CRM_OUTBOX_RETRY_BASE_SECONDS = parseBoundedNumber(process.env.CRM_OUTBOX_RETRY_BASE_SECONDS, 60, { min: 1, max: 86400 });
const CRM_OUTBOX_WORKER_INTERVAL_MS = Math.trunc(parseBoundedNumber(process.env.CRM_OUTBOX_WORKER_INTERVAL_MS, 30000, { min: 0, max: 3600000 }));
const CRM_OUTBOX_RETRY_TTL_HOURS = Math.trunc(parseBoundedNumber(process.env.CRM_OUTBOX_RETRY_TTL_HOURS, 168, { min: 1, max: 8760 }));
const CRM_OUTBOX_DLQ_TTL_HOURS = Math.trunc(parseBoundedNumber(process.env.CRM_OUTBOX_DLQ_TTL_HOURS, 720, { min: 1, max: 8760 }));
const CRM_OUTBOX_SLO_SUCCESS_RATE = parseBoundedNumber(process.env.CRM_OUTBOX_SLO_SUCCESS_RATE, 0.99, { min: 0.5, max: 1 });
const CRM_OUTBOX_SLO_MAX_PENDING_SECONDS = Math.trunc(parseBoundedNumber(process.env.CRM_OUTBOX_SLO_MAX_PENDING_SECONDS, 300, { min: 30, max: 86400 }));
const OWNER_CODE_SALT = process.env.OWNER_CODE_SALT || "";
const BUYER_CODE_SALT = process.env.BUYER_CODE_SALT || OWNER_CODE_SALT || "";

if (!DATABASE_URL) {
  // eslint-disable-next-line no-console
  console.error("[lead-hub] Missing DATABASE_URL");
}

const pool = new Pool({
  connectionString: DATABASE_URL || undefined,
  ssl: DATABASE_URL && DATABASE_SSL_MODE !== "disable" ? { rejectUnauthorized: false } : false,
});

// Si PostgreSQL corta una conexión inactiva (un reinicio suyo), el pool abre otra. Sin este
// aviso, Node lo toma por un error sin atender y para el hub.
pool.on("error", (error) => console.error("[lead-hub] idle database connection lost", codigoDeError(error)));

const contactOutbox = createContactOutbox({
  store: createPostgresContactOutboxStore(pool),
  endpoint: CRM_CONTACT_ENDPOINT,
  token: CRM_AUTH_TOKEN,
  maxAttempts: CRM_OUTBOX_MAX_ATTEMPTS,
  retryBaseSeconds: CRM_OUTBOX_RETRY_BASE_SECONDS,
});

const alerts = createAlerts(pool);

const ALLOWED_USER_SERVICES = new Set([
  "purchase_tracking",
  "document_verification_basic",
  "document_verification_full",
]);

const ALLOWED_OPERATION_SERVICES = new Set([
  "purchase_tracking",
  "document_verification_basic",
  "document_verification_full",
]);

const ALLOWED_SERVICE_STATUSES = new Set([
  "requested",
  "active",
  "in_review",
  "delivered",
  "paused",
  "cancelled",
]);

function normalizeServices(value) {
  const raw = Array.isArray(value) ? value : [];
  return [...new Set(raw.map((item) => String(item || "").trim()).filter((item) => ALLOWED_USER_SERVICES.has(item)))];
}

function normalizeOperationService(value) {
  const service = normalize(value);
  return ALLOWED_OPERATION_SERVICES.has(service) ? service : "";
}

function normalizeServiceStatus(value) {
  const status = normalize(value);
  return ALLOWED_SERVICE_STATUSES.has(status) ? status : "active";
}

async function ensureSchema() {
  await ensureAlertsSchema(pool);
  await pool.query(`
    create table if not exists public.crm_contact_outbox (
      id bigserial primary key,
      external_event_id text not null unique,
      payload jsonb not null,
      status text not null default 'pending',
      attempts integer not null default 0,
      next_attempt_at timestamptz,
      last_attempt_at timestamptz,
      last_error_code text,
      crm_status_code integer,
      delivered_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
  `);
  await pool.query("alter table public.crm_contact_outbox add column if not exists dlq_alerted_at timestamptz;");
  await pool.query("alter table public.crm_contact_outbox add column if not exists dlq_alert_claimed_at timestamptz;");
  await pool.query("create index if not exists crm_contact_outbox_due_idx on public.crm_contact_outbox(status, next_attempt_at);");
  await pool.query(`
    create table if not exists public.leads (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      persona text not null,
      intent text not null,
      contact text not null,
      name text,
      note text,
      listing_id text,
      listing_title text,
      listing_city text,
      source_path text,
      source_href text,
      user_agent text,
      forwarded_for text,
      payload jsonb not null,
      crm_status text not null default 'pending',
      crm_error text
    );
  `);

  await pool.query("alter table public.leads add column if not exists status text not null default 'new';");
  await pool.query("alter table public.leads add column if not exists scheduled_at timestamptz;");
  await pool.query("alter table public.leads add column if not exists outcome text;");
  await pool.query("alter table public.leads add column if not exists outcome_note text;");

  await pool.query(
    "create index if not exists leads_created_at_idx on public.leads(created_at desc);",
  );
  await pool.query(
    "create index if not exists leads_listing_id_idx on public.leads(listing_id);",
  );

  await pool.query(`
    create table if not exists public.listing_metrics (
      listing_id text primary key,
      views bigint not null default 0,
      last_view_at timestamptz
    );
  `);

  await pool.query(`
    create table if not exists public.view_events (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      listing_id text not null
    );
  `);
  await pool.query(
    "create index if not exists view_events_listing_created_idx on public.view_events(listing_id, created_at desc);",
  );

  // Visitas de toda la web (no solo de las fichas): ruta y fuente, sin datos de la persona.
  await pool.query(`
    create table if not exists public.page_events (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      path text not null,
      source text not null default 'directo'
    );
  `);
  await pool.query(
    "create index if not exists page_events_created_idx on public.page_events(created_at desc);",
  );

  await pool.query(`
    create table if not exists public.documents (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      listing_id text not null,
      title text not null,
      status text not null default 'pending',
      note text
    );
  `);

  await pool.query(
    "create index if not exists documents_listing_id_idx on public.documents(listing_id);",
  );

  await pool.query(`
    create table if not exists public.owners (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      name text,
      contact text,
      code_hash text not null unique,
      listing_ids jsonb not null default '[]'::jsonb,
      services jsonb not null default '[]'::jsonb,
      status text not null default 'active'
    );
  `);
  await pool.query("alter table public.owners add column if not exists services jsonb not null default '[]'::jsonb;");

  await pool.query(`
    create table if not exists public.buyers (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      name text,
      contact text not null unique,
      code_hash text not null,
      services jsonb not null default '[]'::jsonb,
      status text not null default 'active'
    );
  `);
  await pool.query("alter table public.buyers add column if not exists services jsonb not null default '[]'::jsonb;");
  await pool.query(
    "create index if not exists buyers_contact_idx on public.buyers(contact);",
  );
  const archivados = await archivaAccesosAntiguos(pool);
  if (archivados) console.log(`[lead-hub] accesos antiguos archivados: ${archivados}`);

  await pool.query(`
    create table if not exists public.milestones (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      listing_id text not null,
      key text not null,
      title text not null,
      status text not null default 'pending',
      due_at timestamptz,
      completed_at timestamptz,
      note text
    );
  `);
  await pool.query(
    "create index if not exists milestones_listing_id_idx on public.milestones(listing_id);",
  );

  await pool.query(`
    create table if not exists public.signature_requests (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      listing_id text not null,
      title text not null,
      status text not null default 'draft',
      provider text,
      external_url text,
      note text
    );
  `);
  await pool.query(
    "create index if not exists signatures_listing_id_idx on public.signature_requests(listing_id);",
  );

  await pool.query(`
    create table if not exists public.privacy_consents (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      persona text not null,
      subject_id text not null,
      contact text,
      name text,
      listing_ids jsonb not null default '[]'::jsonb,
      version text not null,
      accepted_privacy boolean not null default false,
      accepted_operations boolean not null default false,
      accepted_rights boolean not null default false,
      accepted_marketing boolean not null default false,
      signer_name text not null,
      signer_id_doc text,
      signature_text text not null,
      source_path text,
      user_agent text,
      forwarded_for text,
      payload jsonb not null default '{}'::jsonb
    );
  `);
  await pool.query(
    "create index if not exists privacy_consents_subject_idx on public.privacy_consents(persona, subject_id, version, created_at desc);",
  );

  await pool.query(`
    create table if not exists public.operation_services (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      listing_id text not null,
      subject_type text not null,
      subject_contact text,
      subject_id text,
      service text not null,
      status text not null default 'active',
      note text,
      activated_by text,
      unique (listing_id, subject_type, subject_contact, subject_id, service)
    );
  `);
  await pool.query(
    "create index if not exists operation_services_listing_idx on public.operation_services(listing_id, subject_type, subject_contact);",
  );
  await pool.query(
    "create index if not exists operation_services_status_idx on public.operation_services(status, updated_at desc);",
  );

  await pool.query(`
    create table if not exists public.service_audit (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      listing_id text,
      subject_type text,
      subject_contact text,
      subject_id text,
      service text,
      action text not null,
      status text,
      actor text,
      note text,
      payload jsonb not null default '{}'::jsonb
    );
  `);
  await pool.query(
    "create index if not exists service_audit_listing_idx on public.service_audit(listing_id, created_at desc);",
  );
}


function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalize(value) {
  return String(value ?? "").trim();
}

function sha256(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function hashOwnerCode(code) {
  const normalized = normalize(code).toLowerCase();
  if (!normalized) return "";
  return sha256(`${OWNER_CODE_SALT || "v2"}:${normalized}`);
}

function hashBuyerCode(code) {
  const normalized = normalize(code).toLowerCase();
  if (!normalized) return "";
  return sha256(`${BUYER_CODE_SALT || "v2-buyer"}:${normalized}`);
}

function generateOwnerCode() {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // avoid I/O ambiguity
  const digits = "23456789"; // avoid 0/1 ambiguity
  const pick = (chars, n) => {
    const out = [];
    for (let i = 0; i < n; i += 1) out.push(chars[crypto.randomInt(chars.length)]);
    return out.join("");
  };
  return `V2-${pick(letters, 4)}-${pick(digits, 4)}`;
}

function generateBuyerCode() {
  return generateOwnerCode().replace("V2-", "CB-");
}

async function postToSlack(text) {
  if (!SLACK_WEBHOOK_URL) return;
  const res = await fetch(SLACK_WEBHOOK_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    // El código deja ver el estado HTTP en el log sin escribir el error entero.
    throw Object.assign(new Error(`slack_failed:${res.status}:${body.slice(0, 200)}`), { code: `slack_${res.status}` });
  }
}

async function notifySlack(leadRow) {
  if (!SLACK_WEBHOOK_URL) return;
  await postToSlack(avisoDeSolicitud(leadRow));
}

async function pushToCrm(leadRow) {
  if (!CRM_LEADS_ENDPOINT) return;
  const payload = isRecord(leadRow?.payload)
    ? { hub_lead_id: String(leadRow.id), ...leadRow.payload }
    : { hub_lead_id: String(leadRow.id), payload: leadRow?.payload ?? null };

  const buildFallbackEndpoints = () => {
    const endpoints = [CRM_LEADS_ENDPOINT];
    try {
      const configured = new URL(CRM_LEADS_ENDPOINT);
      for (const path of ["/api/leads", "/api/portal_leads", "/api/portal_lead"]) {
        const candidate = new URL(path, configured.origin).toString();
        if (!endpoints.includes(candidate)) endpoints.push(candidate);
      }
    } catch {
      // Relative or malformed endpoints are handled by the primary fetch error.
    }
    return endpoints;
  };

  let res = null;
  let body = "";
  for (const endpoint of buildFallbackEndpoints()) {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(CRM_AUTH_TOKEN ? { authorization: `Bearer ${CRM_AUTH_TOKEN}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (res.ok) return;
    body = await res.text().catch(() => "");
    if (res.status !== 404) break;
  }

  throw new Error(`crm_failed:${res?.status || 0}:${body.slice(0, 200)}`);
}

// Todo lo que cuelga de /v1 exige el token del portal. No añadas rutas fuera de /v1
// salvo comprobaciones de estado sin datos (test/auth-routes.test.js lo vigila).
app.use("/v1", requireHubToken(HUB_TOKEN));

app.get("/healthz", async (_req, res) => {
  try {
    await pool.query("select 1 as ok;");
    res.status(200).json({ ok: true });
  } catch {
    // Es pública: el error entero diría el servidor y el usuario de la base de datos.
    res.status(500).json({ ok: false, error: "db_unavailable" });
  }
});

app.get("/readyz", async (_req, res) => {
  const configured = isOutboxReady({ databaseUrl: DATABASE_URL, endpoint: CRM_CONTACT_ENDPOINT, workerIntervalMs: CRM_OUTBOX_WORKER_INTERVAL_MS });
  try {
    const snapshot = buildOperationalSnapshot(await contactOutbox.operationalStats(), {
      successRateTarget: CRM_OUTBOX_SLO_SUCCESS_RATE,
      maxPendingSeconds: CRM_OUTBOX_SLO_MAX_PENDING_SECONDS,
    });
    res.status(configured ? 200 : 503).json({ ok: configured, configured, database: true, outbox: snapshot });
  } catch {
    res.status(503).json({ ok: false, configured, database: false });
  }
});

app.post("/v1/owners", async (req, res) => {
  if (!OWNER_CODE_SALT) {
    res.status(500).json({ ok: false, error: "owner_code_salt_missing" });
    return;
  }

  const name = normalize(req.body?.name);
  const contact = normalize(req.body?.contact);
  const code = normalize(req.body?.code);
  const listingIds = Array.isArray(req.body?.listing_ids) ? req.body.listing_ids : [];
  const services = normalizeServices(req.body?.services);

  if (!code || listingIds.length === 0) {
    res.status(400).json({ ok: false, error: "missing_fields" });
    return;
  }

  const codeHash = hashOwnerCode(code);
  const insert = await pool.query(
    `
      insert into public.owners(name, contact, code_hash, listing_ids, services)
      values (nullif($1,''), nullif($2,''), $3, $4::jsonb, $5::jsonb)
      on conflict (code_hash) do update set
        name=excluded.name,
        contact=excluded.contact,
        listing_ids=excluded.listing_ids,
        services=excluded.services,
        status='active'
      returning id, created_at, name, contact, listing_ids, services, status;
    `,
    [name, contact, codeHash, JSON.stringify(listingIds), JSON.stringify(services)],
  );

  res.status(200).json({ ok: true, owner: insert.rows[0] });
});

app.post("/v1/owners/create_code", async (req, res) => {
  if (!OWNER_CODE_SALT) {
    res.status(500).json({ ok: false, error: "owner_code_salt_missing" });
    return;
  }

  const name = normalize(req.body?.name);
  const contact = normalize(req.body?.contact);
  const listingIds = Array.isArray(req.body?.listing_ids) ? req.body.listing_ids : [];
  const services = normalizeServices(req.body?.services);
  if (listingIds.length === 0) {
    res.status(400).json({ ok: false, error: "missing_listing_ids" });
    return;
  }

  let code = "";
  let lastError = null;
  for (let i = 0; i < 6; i += 1) {
    code = generateOwnerCode();
    const codeHash = hashOwnerCode(code);
    try {
      const insert = await pool.query(
        `
          insert into public.owners(name, contact, code_hash, listing_ids, services)
          values (nullif($1,''), nullif($2,''), $3, $4::jsonb, $5::jsonb)
          on conflict (code_hash) do update set
            name=excluded.name,
            contact=excluded.contact,
            listing_ids=excluded.listing_ids,
            services=excluded.services,
            status='active'
          returning id, created_at, name, contact, listing_ids, services, status;
        `,
        [name, contact, codeHash, JSON.stringify(listingIds), JSON.stringify(services)],
      );
      res.status(200).json({ ok: true, code, owner: insert.rows[0] });
      return;
    } catch (err) {
      lastError = err;
    }
  }

  res.status(500).json({ ok: false, error: "code_generation_failed", details: String(lastError || "") });
});

app.post("/v1/owners/verify", async (req, res) => {
  if (!OWNER_CODE_SALT) {
    res.status(500).json({ ok: false, error: "owner_code_salt_missing" });
    return;
  }

  const code = normalize(req.body?.code);
  const codeHash = hashOwnerCode(code);
  if (!codeHash) {
    res.status(400).json({ ok: false, error: "missing_code" });
    return;
  }

  const owner = await pool.query(
    "select id, name, contact, listing_ids, services, status from public.owners where code_hash=$1 limit 1;",
    [codeHash],
  );
  const row = owner.rows[0];
  if (!row || row.status !== "active") {
    res.status(401).json({ ok: false, error: "invalid_code" });
    return;
  }

  res.status(200).json({ ok: true, owner: row });
});

app.post("/v1/buyers/create_code", async (req, res) => {
  if (!BUYER_CODE_SALT) {
    res.status(500).json({ ok: false, error: "buyer_code_salt_missing" });
    return;
  }

  if (!isRecord(req.body)) {
    res.status(400).json({ ok: false, error: "invalid_payload" });
    return;
  }

  const contact = normalizeContact(req.body.contact);
  const name = normalize(req.body.name);
  const services = normalizeServices(req.body.services);
  if (!contact) {
    res.status(400).json({ ok: false, error: "missing_contact" });
    return;
  }

  const code = generateBuyerCode();
  const codeHash = hashBuyerCode(code);
  const buyer = await pool.query(
    `
      insert into public.buyers(name, contact, code_hash, services)
      values ($1, $2, $3, $4::jsonb)
      on conflict (contact)
      do update set name=coalesce(nullif($1,''), public.buyers.name), code_hash=$3, services=$4::jsonb, updated_at=now(), status='active'
      returning id, name, contact, services, status, updated_at;
    `,
    [name || null, contact, codeHash, JSON.stringify(services)],
  );

  res.status(200).json({ ok: true, code, buyer: buyer.rows[0] });
});

// Acceso de quien pide información con su correo. El código solo se devuelve al crear el
// acceso, para que el portal lo envíe a ese correo; si ya tenía acceso, no cambia nada, y si estaba
// archivado, vuelve a estar activo con un código nuevo.
app.post("/v1/buyers/access", async (req, res) => {
  if (!BUYER_CODE_SALT) {
    res.status(500).json({ ok: false, error: "buyer_code_salt_missing" });
    return;
  }
  const email = isRecord(req.body) ? normalizeEmail(req.body.email) : "";
  if (!email) {
    res.status(400).json({ ok: false, error: "invalid_email" });
    return;
  }

  const code = generateBuyerCode();
  const created = await pool.query(
    `insert into public.buyers(name, contact, code_hash) values ($1,$2,$3)
     on conflict (contact) do update set code_hash=$3, status='active', updated_at=now() where public.buyers.status='archived'
     returning id;`,
    [normalize(req.body.name) || null, email, hashBuyerCode(code)],
  );
  res.status(200).json(created.rows[0] ? { ok: true, code } : { ok: true });
});

// Si el correo no sale, se deshace el acceso: si no, quedaría un código que nadie conoce
// y la siguiente solicitud ya no lo enviaría.
app.post("/v1/buyers/access/discard", async (req, res) => {
  const email = isRecord(req.body) ? normalizeEmail(req.body.email) : "";
  const codeHash = isRecord(req.body) ? hashBuyerCode(req.body.code) : "";
  if (!email || !codeHash) {
    res.status(400).json({ ok: false, error: "missing_fields" });
    return;
  }
  const removed = await pool.query("update public.buyers set status='archived', updated_at=now() where contact=$1 and code_hash=$2 returning id;", [email, codeHash]);
  res.status(200).json({ ok: removed.rowCount > 0 });
});

app.post("/v1/buyers/verify", async (req, res) => {
  if (!BUYER_CODE_SALT) {
    res.status(500).json({ ok: false, error: "buyer_code_salt_missing" });
    return;
  }

  if (!isRecord(req.body)) {
    res.status(400).json({ ok: false, error: "invalid_payload" });
    return;
  }

  const contact = normalizeContact(req.body.contact);
  const codeHash = hashBuyerCode(req.body.code);
  if (!contact || !codeHash) {
    res.status(400).json({ ok: false, error: "missing_fields" });
    return;
  }

  const buyer = await pool.query(
    "select id, name, contact, services, status from public.buyers where contact = any($1::text[]) and code_hash=$2 and status='active' limit 1;",
    [[...new Set([contact, legacyContact(req.body.contact)])], codeHash],
  );
  const row = buyer.rows[0];
  if (!row) {
    res.status(401).json({ ok: false, error: "invalid_code" });
    return;
  }

  res.status(200).json({ ok: true, buyer: row });
});

app.get("/v1/consents/status", async (req, res) => {
  const persona = normalize(req.query.persona).toLowerCase();
  const subjectId = normalize(req.query.subject_id);
  const version = normalize(req.query.version);
  if (!persona || !subjectId || !version) {
    res.status(400).json({ ok: false, error: "missing_fields" });
    return;
  }

  const consent = await pool.query(
    `
      select id, created_at, persona, subject_id, contact, name, version,
             accepted_privacy, accepted_operations, accepted_rights, accepted_marketing,
             signer_name, signer_id_doc
      from public.privacy_consents
      where persona=$1 and subject_id=$2 and version=$3
        and accepted_privacy=true and accepted_operations=true and accepted_rights=true
      order by created_at desc
      limit 1;
    `,
    [persona, subjectId, version],
  );

  const row = consent.rows[0] || null;
  res.status(200).json({ ok: true, accepted: Boolean(row), consent: row });
});

app.post("/v1/consents", async (req, res) => {
  if (!isRecord(req.body)) {
    res.status(400).json({ ok: false, error: "invalid_payload" });
    return;
  }

  const persona = normalize(req.body.persona).toLowerCase();
  const subjectId = normalize(req.body.subject_id);
  const version = normalize(req.body.version);
  const signerName = normalize(req.body.signer_name);
  const signatureText = normalize(req.body.signature_text);
  const acceptedPrivacy = Boolean(req.body.accepted_privacy);
  const acceptedOperations = Boolean(req.body.accepted_operations);
  const acceptedRights = Boolean(req.body.accepted_rights);
  const acceptedMarketing = Boolean(req.body.accepted_marketing);
  const listingIds = Array.isArray(req.body.listing_ids)
    ? req.body.listing_ids.map((v) => normalize(v)).filter(Boolean)
    : [];

  if (!["comprador", "propietario"].includes(persona) || !subjectId || !version) {
    res.status(400).json({ ok: false, error: "missing_subject" });
    return;
  }

  if (!acceptedPrivacy || !acceptedOperations || !acceptedRights || !signerName || !signatureText) {
    res.status(400).json({ ok: false, error: "missing_acceptance" });
    return;
  }

  const inserted = await pool.query(
    `
      insert into public.privacy_consents(
        persona, subject_id, contact, name, listing_ids, version,
        accepted_privacy, accepted_operations, accepted_rights, accepted_marketing,
        signer_name, signer_id_doc, signature_text, source_path, user_agent, forwarded_for, payload
      )
      values ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb)
      returning id, created_at, persona, subject_id, version, signer_name;
    `,
    [
      persona,
      subjectId,
      normalize(req.body.contact) || null,
      normalize(req.body.name) || null,
      JSON.stringify(listingIds),
      version,
      acceptedPrivacy,
      acceptedOperations,
      acceptedRights,
      acceptedMarketing,
      signerName,
      normalize(req.body.signer_id_doc) || null,
      signatureText,
      normalize(req.body.source_path) || null,
      normalize(req.headers["user-agent"]) || null,
      normalize(req.headers["x-forwarded-for"]) || normalize(req.ip) || null,
      JSON.stringify(req.body.payload && isRecord(req.body.payload) ? req.body.payload : {}),
    ],
  );

  res.status(200).json({ ok: true, consent: inserted.rows[0] });
});

// La solicitud guarda el teléfono como se escribió («+34 600 111 222») y el acceso, normalizado:
// se compara igual que normalizeContact para que el comprador vea sus solicitudes.
const TELEFONO_GUARDADO = (columna) =>
  `regexp_replace(regexp_replace(coalesce(${columna},''), '[[:space:].()-]', '', 'g'), '^([+]34|0034)([0-9]{9})$', '\\2')`;

app.get("/v1/buyers/leads", async (req, res) => {
  const contact = normalizeContact(req.query.contact);
  if (!contact) {
    res.status(400).json({ ok: false, error: "missing_contact" });
    return;
  }

  const leads = await pool.query(
    `
      select
        id, created_at, persona, intent, contact, name, note,
        listing_id, listing_title, listing_city, status, scheduled_at,
        outcome, outcome_note, crm_status
      from public.leads
      where persona='comprador'
        and (
          lower(contact)=$1
          or lower(coalesce(payload->>'email',''))=$1
          or lower(coalesce(payload->>'phone',''))=$1
          or ${TELEFONO_GUARDADO("contact")}=$1
          or ${TELEFONO_GUARDADO("payload->>'phone'")}=$1
        )
      order by id desc
      limit 100;
    `,
    [contact],
  );

  res.status(200).json({ ok: true, leads: leads.rows });
});

app.get("/v1/buyers", async (req, res) => {
  const query = normalize(req.query.q).toLowerCase();
  const limitRaw = Number(req.query.limit || 80);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(150, limitRaw)) : 80;
  const rows = await pool.query(
    `
      select id, created_at, updated_at, name, contact, services, status
      from public.buyers
      where ($1 = '' or lower(coalesce(name,'')) like '%' || $1 || '%' or lower(contact) like '%' || $1 || '%')
      order by updated_at desc nulls last, id desc
      limit $2;
    `,
    [query, limit],
  );

  res.status(200).json({ ok: true, buyers: rows.rows });
});

app.get("/v1/owners", async (req, res) => {
  const query = normalize(req.query.q).toLowerCase();
  const listingId = normalize(req.query.listing_id);
  const limitRaw = Number(req.query.limit || 80);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(150, limitRaw)) : 80;
  const rows = await pool.query(
    `
      select id, created_at, name, contact, listing_ids, services, status
      from public.owners
      where
        ($1 = '' or lower(coalesce(name,'')) like '%' || $1 || '%' or lower(coalesce(contact,'')) like '%' || $1 || '%')
        and ($2 = '' or listing_ids ? $2)
      order by id desc
      limit $3;
    `,
    [query, listingId, limit],
  );

  res.status(200).json({ ok: true, owners: rows.rows });
});

app.get("/v1/operation_services", async (req, res) => {
  const listingId = normalize(req.query.listing_id);
  const subjectContact = normalizeContact(req.query.subject_contact);
  const subjectType = normalize(req.query.subject_type);
  const status = normalize(req.query.status);
  const service = normalizeOperationService(req.query.service);
  const where = [];
  const args = [];
  if (listingId) {
    args.push(listingId);
    where.push(`listing_id=$${args.length}`);
  }
  if (subjectContact) {
    args.push(subjectContact);
    where.push(`lower(coalesce(subject_contact,''))=$${args.length}`);
  }
  if (subjectType === "buyer" || subjectType === "owner") {
    args.push(subjectType);
    where.push(`subject_type=$${args.length}`);
  }
  if (status && ALLOWED_SERVICE_STATUSES.has(status)) {
    args.push(status);
    where.push(`status=$${args.length}`);
  }
  if (service) {
    args.push(service);
    where.push(`service=$${args.length}`);
  }
  const limitRaw = Number(req.query.limit || 120);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(300, limitRaw)) : 120;
  args.push(limit);
  const sql = `
    select id, created_at, updated_at, listing_id, subject_type, subject_contact, subject_id, service, status, note, activated_by
    from public.operation_services
    ${where.length ? `where ${where.join(" and ")}` : ""}
    order by updated_at desc, id desc
    limit $${args.length};
  `;
  const rows = await pool.query(sql, args);
  res.status(200).json({ ok: true, services: rows.rows });
});

app.get("/v1/operation_services/summary", async (req, res) => {
  const summary = await pool.query(
    `
      select
        count(*)::int as total,
        count(*) filter (where status in ('active','in_review','requested'))::int as open,
        count(*) filter (where service='purchase_tracking' and status in ('active','in_review','requested'))::int as tracking_open,
        count(*) filter (where service like 'document_verification%' and status in ('active','in_review','requested'))::int as verification_open,
        count(*) filter (where subject_type='buyer' and status in ('active','in_review','requested'))::int as buyer_open,
        count(*) filter (where subject_type='owner' and status in ('active','in_review','requested'))::int as owner_open
      from public.operation_services;
    `,
  );

  const byStatus = await pool.query(
    `
      select status, count(*)::int as total
      from public.operation_services
      group by status
      order by total desc, status asc;
    `,
  );

  res.status(200).json({ ok: true, summary: summary.rows[0], by_status: byStatus.rows });
});

app.post("/v1/operation_services", async (req, res) => {
  if (!isRecord(req.body)) {
    res.status(400).json({ ok: false, error: "invalid_payload" });
    return;
  }

  const listingId = normalize(req.body.listing_id);
  const subjectType = normalize(req.body.subject_type);
  const subjectContact = normalizeContact(req.body.subject_contact);
  const subjectId = normalize(req.body.subject_id);
  const service = normalizeOperationService(req.body.service);
  const status = normalizeServiceStatus(req.body.status);
  const note = normalize(req.body.note);
  const actor = normalize(req.body.actor) || "admin";
  if (!listingId || !service || (subjectType !== "buyer" && subjectType !== "owner") || (!subjectContact && !subjectId)) {
    res.status(400).json({ ok: false, error: "missing_fields" });
    return;
  }

  let saved = null;
  if (subjectContact) {
    saved = await pool.query(
      `
        update public.operation_services
        set status=$5, note=nullif($6,''), activated_by=$7, subject_id=coalesce(nullif($4,''), subject_id), updated_at=now()
        where listing_id=$1 and subject_type=$2 and lower(coalesce(subject_contact,''))=$3 and service=$8
        returning id, created_at, updated_at, listing_id, subject_type, subject_contact, subject_id, service, status, note, activated_by;
      `,
      [listingId, subjectType, subjectContact, subjectId, status, note, actor, service],
    );
  }
  if (!saved?.rows?.[0]) {
    saved = await pool.query(
      `
        insert into public.operation_services(
          listing_id, subject_type, subject_contact, subject_id, service, status, note, activated_by
        )
        values ($1,$2,nullif($3,''),nullif($4,''),$5,$6,nullif($7,''),$8)
        returning id, created_at, updated_at, listing_id, subject_type, subject_contact, subject_id, service, status, note, activated_by;
      `,
      [listingId, subjectType, subjectContact, subjectId, service, status, note, actor],
    );
  }
  await pool.query(
    `
      insert into public.service_audit(listing_id, subject_type, subject_contact, subject_id, service, action, status, actor, note, payload)
      values ($1,$2,nullif($3,''),nullif($4,''),$5,'service_status',$6,$7,nullif($8,''),$9::jsonb);
    `,
    [listingId, subjectType, subjectContact, subjectId, service, status, actor, note, JSON.stringify({ source: "operation_services" })],
  );

  res.status(200).json({ ok: true, service: saved.rows[0] });
});

app.get("/v1/service_audit", async (req, res) => {
  const listingId = normalize(req.query.listing_id);
  const subjectContact = normalizeContact(req.query.subject_contact);
  const where = [];
  const args = [];
  if (listingId) {
    args.push(listingId);
    where.push(`listing_id=$${args.length}`);
  }
  if (subjectContact) {
    args.push(subjectContact);
    where.push(`lower(coalesce(subject_contact,''))=$${args.length}`);
  }
  args.push(80);
  const rows = await pool.query(
    `
      select id, created_at, listing_id, subject_type, subject_contact, subject_id, service, action, status, actor, note
      from public.service_audit
      ${where.length ? `where ${where.join(" and ")}` : ""}
      order by id desc
      limit $${args.length};
    `,
    args,
  );
  res.status(200).json({ ok: true, audit: rows.rows });
});

app.get("/v1/qa/summary", async (req, res) => {
  const rows = await pool.query(
    `
      select
        (select count(*)::int from public.leads where lower(contact) like 'qa-%@example.com' or lower(coalesce(name,'')) like 'qa %' or lower(coalesce(note,'')) like '%prueba real qa%') as leads,
        (select count(*)::int from public.buyers where lower(contact) like 'qa-%@example.com' or lower(coalesce(name,'')) like 'qa %') as buyers,
        (select count(*)::int from public.owners where lower(coalesce(contact,'')) like 'qa-%@example.com' or lower(coalesce(name,'')) like 'qa %') as owners,
        (select count(*)::int from public.operation_services where lower(coalesce(subject_contact,'')) like 'qa-%@example.com' or lower(coalesce(note,'')) like '%qa%') as operation_services,
        (select count(*)::int from public.privacy_consents where lower(coalesce(contact,'')) like 'qa-%@example.com' or lower(coalesce(name,'')) like 'qa %') as consents;
    `,
  );

  res.status(200).json({ ok: true, summary: rows.rows[0] });
});

app.post("/v1/qa/archive", async (req, res) => {
  const confirm = normalize(req.body?.confirm);
  if (confirm !== "ARCHIVE_QA") {
    res.status(400).json({ ok: false, error: "missing_confirmation" });
    return;
  }

  const actor = normalize(req.body?.actor) || "admin";
  const operationServices = await pool.query(
    `
      update public.operation_services
      set status='cancelled',
          note=concat(coalesce(note,''), case when coalesce(note,'') = '' then '' else ' · ' end, 'Archivado QA'),
          activated_by=$1,
          updated_at=now()
      where status <> 'cancelled'
        and (lower(coalesce(subject_contact,'')) like 'qa-%@example.com' or lower(coalesce(note,'')) like '%qa%')
      returning listing_id, subject_type, subject_contact, subject_id, service, status;
    `,
    [actor],
  );

  for (const row of operationServices.rows) {
    await pool.query(
      `
        insert into public.service_audit(listing_id, subject_type, subject_contact, subject_id, service, action, status, actor, note, payload)
        values ($1,$2,$3,$4,$5,'qa_archive','cancelled',$6,'Archivado QA',$7::jsonb);
      `,
      [
        row.listing_id,
        row.subject_type,
        row.subject_contact,
        row.subject_id,
        row.service,
        actor,
        JSON.stringify({ source: "qa_archive" }),
      ],
    );
  }

  const buyers = await pool.query(
    "update public.buyers set status='archived', updated_at=now() where status <> 'archived' and (lower(contact) like 'qa-%@example.com' or lower(coalesce(name,'')) like 'qa %') returning id;",
  );
  const owners = await pool.query(
    "update public.owners set status='archived' where status <> 'archived' and (lower(coalesce(contact,'')) like 'qa-%@example.com' or lower(coalesce(name,'')) like 'qa %') returning id;",
  );
  const leads = await pool.query(
    "update public.leads set status='rejected', outcome='qa_archive', outcome_note='Archivado QA' where (lower(contact) like 'qa-%@example.com' or lower(coalesce(name,'')) like 'qa %' or lower(coalesce(note,'')) like '%prueba real qa%') returning id;",
  );

  res.status(200).json({
    ok: true,
    archived: {
      operation_services: operationServices.rowCount,
      buyers: buyers.rowCount,
      owners: owners.rowCount,
      leads: leads.rowCount,
    },
  });
});

app.get("/v1/metrics", async (req, res) => {
  const listingId = normalize(req.query.listing_id);
  if (!listingId) {
    res.status(400).json({ ok: false, error: "missing_listing_id" });
    return;
  }

  const metrics = await pool.query(
    "select listing_id, views, last_view_at from public.listing_metrics where listing_id=$1;",
    [listingId],
  );
  const row = metrics.rows[0] ?? { listing_id: listingId, views: 0, last_view_at: null };

  const counts = await pool.query(
    `
      select
        count(*)::int as leads_total,
        count(*) filter (where intent='info')::int as leads_info,
        count(*) filter (where intent='visita')::int as leads_visita,
        count(*) filter (where intent='oferta')::int as leads_oferta
      from public.leads
      where listing_id=$1;
    `,
    [listingId],
  );

  res.status(200).json({ ok: true, metrics: row, counts: counts.rows[0] });
});

app.get("/v1/metrics/timeseries", async (req, res) => {
  const listingId = normalize(req.query.listing_id);
  if (!listingId) {
    res.status(400).json({ ok: false, error: "missing_listing_id" });
    return;
  }

  const daysRaw = normalize(req.query.days);
  const days = Math.min(90, Math.max(7, Number(daysRaw || "14") || 14));

  const rows = await pool.query(
    `
      with series as (
        select
          (current_date - (n * interval '1 day'))::date as day
        from generate_series(0, $2::int - 1) as n
      ),
      v as (
        select date_trunc('day', created_at)::date as day, count(*)::int as views
        from public.view_events
        where listing_id=$1 and created_at >= (current_date - (($2::int - 1) * interval '1 day'))
        group by 1
      ),
      l as (
        select
          date_trunc('day', created_at)::date as day,
          count(*)::int as leads,
          count(*) filter (where intent='visita')::int as visits,
          count(*) filter (where intent='info')::int as info,
          count(*) filter (where intent='oferta')::int as offers
        from public.leads
        where listing_id=$1 and created_at >= (current_date - (($2::int - 1) * interval '1 day'))
        group by 1
      )
      select
        series.day::text as day,
        coalesce(v.views, 0)::int as views,
        coalesce(l.leads, 0)::int as leads,
        coalesce(l.visits, 0)::int as visits,
        coalesce(l.info, 0)::int as info,
        coalesce(l.offers, 0)::int as offers
      from series
      left join v on v.day=series.day
      left join l on l.day=series.day
      order by series.day asc;
    `,
    [listingId, days],
  );

  res.status(200).json({
    ok: true,
    listing_id: listingId,
    days,
    points: rows.rows,
  });
});

app.post("/v1/events/view", async (req, res) => {
  if (!isRecord(req.body)) {
    res.status(400).json({ ok: false, error: "invalid_payload" });
    return;
  }

  const listingId = normalize(req.body.listing_id);
  if (!listingId) {
    res.status(400).json({ ok: false, error: "missing_listing_id" });
    return;
  }

  const updated = await pool.query(
    `
      insert into public.listing_metrics(listing_id, views, last_view_at)
      values ($1, 1, now())
      on conflict (listing_id)
      do update set views=public.listing_metrics.views + 1, last_view_at=now()
      returning listing_id, views, last_view_at;
    `,
    [listingId],
  );

  await pool.query(
    "insert into public.view_events(listing_id) values ($1);",
    [listingId],
  );

  res.status(200).json({ ok: true, metrics: updated.rows[0] });
});

app.post("/v1/events/page", async (req, res) => {
  if (!isRecord(req.body)) {
    res.status(400).json({ ok: false, error: "invalid_payload" });
    return;
  }
  const path = normalizePath(req.body.path);
  if (!isCountable(path)) {
    res.status(200).json({ ok: true, counted: false });
    return;
  }
  const source = normalizeSource({
    utm: req.body.utm_source,
    referrerHost: req.body.referrer_host,
    siteHost: req.body.site_host,
  });
  await pool.query("insert into public.page_events(path, source) values ($1, $2);", [path, source]);
  res.status(200).json({ ok: true, counted: true });
});

// Avisos por correo del portal (alerts.js). Los errores van sin detalle: el de Postgres
// puede llevar dentro el correo de la persona.
const avisos = (tarea) => async (req, res) => {
  try {
    await tarea(req, res, isRecord(req.body) ? req.body : {});
  } catch (error) {
    console.error("[lead-hub] alerts failed", error?.code || error?.name || "error");
    if (!res.headersSent) res.status(500).json({ ok: false, error: "alerts_failed" });
  }
};
const idDeAviso = (value) => (/^\d{1,18}$/.test(String(value ?? "")) ? String(value) : "");

app.post("/v1/alerts", avisos(async (_req, res, body) => {
  const alert = normalizeAlert(body);
  if (!alert) return void res.status(400).json({ ok: false, error: "invalid_alert" });
  res.json({ ok: true, ...(await alerts.create(alert)) });
}));
app.post("/v1/alerts/discard", avisos(async (_req, res, body) => {
  const id = idDeAviso(body.id);
  if (!id) return void res.status(400).json({ ok: false, error: "invalid_id" });
  res.json({ ok: await alerts.discard(id) });
}));
app.post("/v1/alerts/confirm", avisos(async (_req, res, body) => {
  const id = idDeAviso(body.id);
  const ok = id ? await alerts.confirm(body.token, id, body.agency_contact === true) : false;
  res.status(ok ? 200 : 404).json({ ok });
}));
app.post("/v1/alerts/withdraw-contact", avisos(async (_req, res, body) => {
  const ok = await alerts.withdrawContact(body.token);
  res.status(ok ? 200 : 404).json({ ok });
}));
app.post("/v1/alerts/list", avisos(async (_req, res, body) => {
  const person = await alerts.list(body.token);
  res.status(person ? 200 : 404).json({ ok: Boolean(person), ...person });
}));
app.post("/v1/alerts/remove", avisos(async (_req, res, body) => {
  const id = body.id == null ? null : idDeAviso(body.id);
  if (id === "") return void res.status(400).json({ ok: false, error: "invalid_id" });
  const ok = await alerts.remove(body.token, id);
  res.status(ok ? 200 : 404).json({ ok });
}));
app.post("/v1/alerts/due", avisos(async (_req, res, body) => {
  res.json({ ok: true, people: await alerts.due(parseBoundedNumber(body.wait_hours, 20, { min: 0, max: 720 })) });
}));
app.post("/v1/alerts/claim", avisos(async (_req, res, body) => {
  const personId = idDeAviso(body.person_id);
  const seen = isRecord(body.seen) ? Object.entries(body.seen).map(([id, visto]) => [idDeAviso(id), normalizeSeen(visto)]) : [];
  if (!personId || !Number.isInteger(body.version) || seen.some(([id, visto]) => !id || !visto)) {
    return void res.status(400).json({ ok: false, error: "invalid_claim" });
  }
  const ok = await alerts.claim({
    personId, version: body.version, seen: Object.fromEntries(seen), sent: body.sent === true, lastSentAt: body.last_sent_at || null,
  });
  res.json({ ok });
}));
app.get("/v1/alerts/summary", avisos(async (_req, res) => {
  res.json({ ok: true, ...(await alerts.summary()) });
}));

app.get("/v1/events/page/summary", async (req, res) => {
  const days = Math.min(90, Math.max(1, Number(normalize(req.query.days) || "7") || 7));
  const desde = "now() - ($1::int * interval '1 day')";
  const [total, porDia, porFuente, porRuta] = await Promise.all([
    pool.query(`select count(*)::int as visitas from public.page_events where created_at >= ${desde};`, [days]),
    pool.query(
      `select (created_at at time zone 'Europe/Madrid')::date::text as dia, count(*)::int as visitas
       from public.page_events where created_at >= ${desde} group by 1 order by 1;`,
      [days],
    ),
    pool.query(
      `select source as fuente, count(*)::int as visitas
       from public.page_events where created_at >= ${desde} group by 1 order by 2 desc;`,
      [days],
    ),
    pool.query(
      `select path as ruta, count(*)::int as visitas
       from public.page_events where created_at >= ${desde} group by 1 order by 2 desc limit 15;`,
      [days],
    ),
  ]);
  res.status(200).json({
    ok: true,
    days,
    visitas: total.rows[0]?.visitas ?? 0,
    por_dia: porDia.rows,
    por_fuente: porFuente.rows,
    por_ruta: porRuta.rows,
  });
});

app.get("/v1/leads/recent", async (req, res) => {
  const limitRaw = Number(req.query.limit || 20);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, limitRaw)) : 20;

  const query = await pool.query(
    `
      select
        id,
        created_at,
        persona,
        intent,
        contact,
        name,
        listing_id,
        listing_title,
        listing_city,
        crm_status,
        crm_error
      from public.leads
      order by id desc
      limit $1
    `,
    [limit],
  );

  res.status(200).json({ ok: true, leads: query.rows });
});

app.get("/v1/config", async (req, res) => {
  let slackHost = null;
  if (SLACK_WEBHOOK_URL) {
    try {
      slackHost = new URL(SLACK_WEBHOOK_URL).host;
    } catch {
      slackHost = "invalid_url";
    }
  }

  const slackEnvKeys = Object.keys(process.env).filter((key) =>
    key.toLowerCase().includes("slack"),
  );

  res.status(200).json({
    ok: true,
    hubConfigured: Boolean(HUB_TOKEN),
    slackConfigured: Boolean(SLACK_WEBHOOK_URL),
    slackWebhookHost: slackHost,
    slackWebhookLength: SLACK_WEBHOOK_URL.length,
    slackEnvKeys,
    ownerCodeConfigured: Boolean(OWNER_CODE_SALT),
    buyerCodeConfigured: Boolean(BUYER_CODE_SALT),
    databaseConfigured: Boolean(DATABASE_URL),
    crmConfigured: Boolean(CRM_LEADS_ENDPOINT),
  });
});

app.get("/v1/leads/search", async (req, res) => {
  const listingId = normalize(req.query.listing_id);
  const intent = normalize(req.query.intent);
  const limitRaw = Number(req.query.limit || 50);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(100, limitRaw)) : 50;

  if (!listingId) {
    res.status(400).json({ ok: false, error: "missing_listing_id" });
    return;
  }

  const whereIntent = intent === "info" || intent === "visita" || intent === "oferta" || intent === "contacto";
  const query = await pool.query(
    `
      select
        id,
        created_at,
        persona,
        intent,
        contact,
        name,
        note,
        listing_id,
        listing_title,
        listing_city,
        status,
        scheduled_at,
        outcome,
        outcome_note
      from public.leads
      where listing_id=$1
      ${whereIntent ? "and intent=$2" : ""}
      order by id desc
      limit ${whereIntent ? "$3" : "$2"}
    `,
    whereIntent ? [listingId, intent, limit] : [listingId, limit],
  );

  res.status(200).json({ ok: true, leads: query.rows });
});

app.post("/v1/leads/:id/status", async (req, res) => {
  const id = normalize(req.params.id);
  const status = normalize(req.body?.status);
  const outcome = normalize(req.body?.outcome);
  const outcomeNote = normalize(req.body?.outcome_note);
  const scheduledAt = normalize(req.body?.scheduled_at);

  const allowedStatus = new Set(["new", "contacted", "scheduled", "done", "rejected"]);
  if (!allowedStatus.has(status)) {
    res.status(400).json({ ok: false, error: "invalid_status" });
    return;
  }

  const updated = await pool.query(
    `
      update public.leads
      set
        status=$2,
        scheduled_at = case when $3 = '' then scheduled_at else $3::timestamptz end,
        outcome = nullif($4,''),
        outcome_note = nullif($5,'')
      where id=$1
      returning
        id, created_at, persona, intent, contact, name, note,
        listing_id, listing_title, listing_city, status, scheduled_at, outcome, outcome_note;
    `,
    [id, status, scheduledAt, outcome, outcomeNote],
  );

  if (!updated.rows[0]) {
    res.status(404).json({ ok: false, error: "not_found" });
    return;
  }

  res.status(200).json({ ok: true, lead: updated.rows[0] });
});

app.post("/v1/leads/:id/retry_crm", async (req, res) => {
  if (!CRM_LEADS_ENDPOINT) {
    res.status(500).json({ ok: false, error: "crm_not_configured" });
    return;
  }

  const id = normalize(req.params.id);
  if (!id) {
    res.status(400).json({ ok: false, error: "missing_id" });
    return;
  }

  const lead = await pool.query("select * from public.leads where id=$1 limit 1;", [id]);
  const row = lead.rows[0];
  if (!row) {
    res.status(404).json({ ok: false, error: "not_found" });
    return;
  }

  try {
    await pushToCrm(row);
    await pool.query("update public.leads set crm_status='sent', crm_error=null where id=$1;", [row.id]);
    res.status(200).json({ ok: true });
  } catch (error) {
    await pool.query("update public.leads set crm_status='error', crm_error=$2 where id=$1;", [
      row.id,
      String(error).slice(0, 500),
    ]);
    res.status(502).json({ ok: false, error: String(error) });
  }
});

app.get("/v1/documents", async (req, res) => {
  const listingId = normalize(req.query.listing_id);
  if (!listingId) {
    res.status(400).json({ ok: false, error: "missing_listing_id" });
    return;
  }

  const docs = await pool.query(
    `
      select id, created_at, updated_at, listing_id, title, status, note
      from public.documents
      where listing_id=$1
      order by id desc;
    `,
    [listingId],
  );
  res.status(200).json({ ok: true, documents: docs.rows });
});

app.post("/v1/documents", async (req, res) => {
  if (!isRecord(req.body)) {
    res.status(400).json({ ok: false, error: "invalid_payload" });
    return;
  }

  const listingId = normalize(req.body.listing_id);
  const title = normalize(req.body.title);
  const note = normalize(req.body.note);

  if (!listingId || !title) {
    res.status(400).json({ ok: false, error: "missing_fields" });
    return;
  }

  const doc = await pool.query(
    `
      insert into public.documents(listing_id, title, status, note)
      values ($1, $2, 'pending', nullif($3,''))
      returning id, created_at, updated_at, listing_id, title, status, note;
    `,
    [listingId, title, note],
  );

  res.status(200).json({ ok: true, document: doc.rows[0] });
});

app.patch("/v1/documents/:id", async (req, res) => {
  const id = normalize(req.params.id);
  const status = normalize(req.body?.status);
  const note = normalize(req.body?.note);

  const allowedStatus = new Set(["pending", "uploaded", "approved", "rejected"]);
  if (!allowedStatus.has(status)) {
    res.status(400).json({ ok: false, error: "invalid_status" });
    return;
  }

  const updated = await pool.query(
    `
      update public.documents
      set status=$2, note=nullif($3,''), updated_at=now()
      where id=$1
      returning id, created_at, updated_at, listing_id, title, status, note;
    `,
    [id, status, note],
  );

  if (!updated.rows[0]) {
    res.status(404).json({ ok: false, error: "not_found" });
    return;
  }

  res.status(200).json({ ok: true, document: updated.rows[0] });
});

app.get("/v1/milestones", async (req, res) => {
  const listingId = normalize(req.query.listing_id);
  if (!listingId) {
    res.status(400).json({ ok: false, error: "missing_listing_id" });
    return;
  }

  const milestones = await pool.query(
    `
      select id, created_at, updated_at, listing_id, key, title, status, due_at, completed_at, note
      from public.milestones
      where listing_id=$1
      order by id asc;
    `,
    [listingId],
  );
  res.status(200).json({ ok: true, milestones: milestones.rows });
});

app.post("/v1/milestones", async (req, res) => {
  const listingId = normalize(req.body?.listing_id);
  const key = normalize(req.body?.key);
  const title = normalize(req.body?.title);
  const dueAt = normalize(req.body?.due_at);
  const note = normalize(req.body?.note);

  if (!listingId || !key || !title) {
    res.status(400).json({ ok: false, error: "missing_fields" });
    return;
  }

  const inserted = await pool.query(
    `
      insert into public.milestones(listing_id, key, title, status, due_at, note)
      values ($1,$2,$3,'pending', nullif($4,'')::timestamptz, nullif($5,''))
      returning id, created_at, updated_at, listing_id, key, title, status, due_at, completed_at, note;
    `,
    [listingId, key, title, dueAt, note],
  );
  res.status(200).json({ ok: true, milestone: inserted.rows[0] });
});

app.patch("/v1/milestones/:id", async (req, res) => {
  const id = normalize(req.params.id);
  const status = normalize(req.body?.status);
  const note = normalize(req.body?.note);

  const allowedStatus = new Set(["pending", "in_progress", "done"]);
  if (!allowedStatus.has(status)) {
    res.status(400).json({ ok: false, error: "invalid_status" });
    return;
  }

  const updated = await pool.query(
    `
      update public.milestones
      set
        status=$2,
        note=nullif($3,''),
        updated_at=now(),
        completed_at = case when $2='done' then now() else null end
      where id=$1
      returning id, created_at, updated_at, listing_id, key, title, status, due_at, completed_at, note;
    `,
    [id, status, note],
  );

  if (!updated.rows[0]) {
    res.status(404).json({ ok: false, error: "not_found" });
    return;
  }

  res.status(200).json({ ok: true, milestone: updated.rows[0] });
});

app.get("/v1/signatures", async (req, res) => {
  const listingId = normalize(req.query.listing_id);
  if (!listingId) {
    res.status(400).json({ ok: false, error: "missing_listing_id" });
    return;
  }

  const signatures = await pool.query(
    `
      select id, created_at, updated_at, listing_id, title, status, provider, external_url, note
      from public.signature_requests
      where listing_id=$1
      order by id desc;
    `,
    [listingId],
  );
  res.status(200).json({ ok: true, signatures: signatures.rows });
});

app.post("/v1/signatures", async (req, res) => {
  const listingId = normalize(req.body?.listing_id);
  const title = normalize(req.body?.title);
  const note = normalize(req.body?.note);
  const provider = normalize(req.body?.provider) || "pending";

  if (!listingId || !title) {
    res.status(400).json({ ok: false, error: "missing_fields" });
    return;
  }

  const inserted = await pool.query(
    `
      insert into public.signature_requests(listing_id, title, status, provider, note)
      values ($1,$2,'draft',$3,nullif($4,''))
      returning id, created_at, updated_at, listing_id, title, status, provider, external_url, note;
    `,
    [listingId, title, provider, note],
  );

  try {
    await postToSlack(
      `Nueva solicitud de firma\nInmueble: ${listingId}\nDocumento: ${title}`,
    );
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn("[lead-hub] Slack notify failed", codigoDeError(error));
  }

  res.status(200).json({ ok: true, signature: inserted.rows[0] });
});

app.patch("/v1/signatures/:id", async (req, res) => {
  const id = normalize(req.params.id);
  const status = normalize(req.body?.status);
  const externalUrl = normalize(req.body?.external_url);
  const note = normalize(req.body?.note);

  const allowedStatus = new Set(["draft", "sent", "signed", "failed"]);
  if (!allowedStatus.has(status)) {
    res.status(400).json({ ok: false, error: "invalid_status" });
    return;
  }

  const updated = await pool.query(
    `
      update public.signature_requests
      set
        status=$2,
        external_url=nullif($3,''),
        note=nullif($4,''),
        updated_at=now()
      where id=$1
      returning id, created_at, updated_at, listing_id, title, status, provider, external_url, note;
    `,
    [id, status, externalUrl, note],
  );

  if (!updated.rows[0]) {
    res.status(404).json({ ok: false, error: "not_found" });
    return;
  }
  res.status(200).json({ ok: true, signature: updated.rows[0] });
});

app.post("/v1/slack/test", async (req, res) => {
  if (!SLACK_WEBHOOK_URL) {
    res.status(500).json({ ok: false, error: "slack_not_configured" });
    return;
  }

  const text = normalize(req.body?.text) || "Test lead-hub → Slack (Verifika2)";
  try {
    await postToSlack(text);
    res.status(200).json({ ok: true });
  } catch (error) {
    res.status(502).json({ ok: false, error: String(error) });
  }
});

app.post("/v1/crm-contacts", async (req, res) => {
  if (!isRecord(req.body)) return res.status(400).json({ ok: false, error: "invalid_payload" });
  const eventId = normalizeExternalEventId(req.body.external_event_id);
  if (!eventId) return res.status(400).json({ ok: false, error: "invalid_event_id" });
  const result = await contactOutbox.enqueue(eventId, { ...req.body, external_event_id: eventId });
  return res.status(result.status === "delivered" ? 200 : 202).json({ ok: true, event_id: eventId, delivery_status: result.status, replay: result.replay });
});

app.post("/v1/crm-contacts/retry", async (req, res) => {
  const rawEventId = req.body?.event_id;
  if (rawEventId != null && String(rawEventId).trim()) {
    const eventId = normalizeExternalEventId(rawEventId);
    if (!eventId) return res.status(400).json({ ok: false, error: "invalid_event_id" });
    const result = await contactOutbox.replayDeadLetter(eventId);
    return res.status(result.accepted ? 200 : 409).json({ ok: result.accepted, event_id: eventId, delivery_status: result.status });
  }
  const results = await contactOutbox.retryDue(req.body?.limit);
  return res.status(200).json({ ok: true, processed: results.length, results });
});

app.get("/v1/crm-contacts/status", async (req, res) => {
  return res.status(200).json({ ok: true, ...(await contactOutbox.status()) });
});

app.get("/v1/crm-contacts/metrics", async (req, res) => {
  const outbox = buildOperationalSnapshot(await contactOutbox.operationalStats(), {
    successRateTarget: CRM_OUTBOX_SLO_SUCCESS_RATE,
    maxPendingSeconds: CRM_OUTBOX_SLO_MAX_PENDING_SECONDS,
  });
  return res.status(200).json({ ok: true, configured: Boolean(DATABASE_URL && CRM_CONTACT_ENDPOINT), dlq_alert_configured: Boolean(SLACK_WEBHOOK_URL), outbox });
});

app.post("/v1/leads", async (req, res) => {
  if (!isRecord(req.body)) {
    res.status(400).json({ ok: false, error: "invalid_payload" });
    return;
  }

  const payload = req.body;
  const persona = normalize(payload.persona) === "propietario" ? "propietario" : "comprador";
  const intentRaw = normalize(payload.intent);
  const intent =
    intentRaw === "visita"
      ? "visita"
      : intentRaw === "oferta"
        ? "oferta"
        : intentRaw === "contacto"
          ? "contacto"
          : "info";
  const contact = normalize(payload.contact);
  if (!contact) {
    res.status(400).json({ ok: false, error: "missing_contact" });
    return;
  }

  // eslint-disable-next-line no-console
  console.log(
    `[lead-hub] lead received intent=${intent} persona=${persona}`,
  );

  const listing = isRecord(payload.listing) ? payload.listing : null;
  const listingId = listing ? normalize(listing.id) : "";
  const listingTitle = listing ? normalize(listing.title) : "";
  const listingCity = listing ? normalize(listing.city) : "";

  const source = isRecord(payload.source) ? payload.source : null;
  const sourcePath = source ? normalize(source.path) : "";
  const sourceHref = source ? normalize(source.href) : "";

  const envelope = {
    ...payload,
    receivedAt: new Date().toISOString(),
    userAgent: req.headers["user-agent"] || "",
    forwardedFor: req.headers["x-forwarded-for"] || "",
  };

  // Sin este catch, Node vuelca al log el error entero de PostgreSQL, con datos de la fila, y se para.
  let insert;
  try {
    insert = await pool.query(
      `
        insert into public.leads(
          persona, intent, contact, name, note,
          listing_id, listing_title, listing_city,
          source_path, source_href,
          user_agent, forwarded_for,
          payload
        )
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        returning *
      `,
      [
        persona,
        intent,
        contact,
        normalize(payload.name) || null,
        normalize(payload.note) || null,
        listingId || null,
        listingTitle || null,
        listingCity || null,
        sourcePath || null,
        sourceHref || null,
        req.headers["user-agent"] || "",
        req.headers["x-forwarded-for"] || "",
        envelope,
      ],
    );
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error("[lead-hub] lead save failed", error?.code || error?.name || "error");
    res.status(500).json({ ok: false, error: "lead_not_saved" });
    return;
  }

  const leadRow = insert.rows[0];
  res.status(200).json({ ok: true, id: String(leadRow.id) });

  try {
    await notifySlack(leadRow);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn("[lead-hub] Slack notify failed", error?.code || error?.name || "error");
  }

  try {
    if (CRM_LEADS_ENDPOINT) {
      await pushToCrm(leadRow);
      await pool.query(
        "update public.leads set crm_status='sent', crm_error=null where id=$1;",
        [leadRow.id],
      );
    } else {
      await pool.query(
        "update public.leads set crm_status='skipped', crm_error=null where id=$1;",
        [leadRow.id],
      );
    }
  } catch (error) {
    await pool
      .query("update public.leads set crm_status='error', crm_error=$2 where id=$1;", [
        leadRow.id,
        String(error).slice(0, 500),
      ])
      .catch((failure) => {
        // eslint-disable-next-line no-console
        console.error("[lead-hub] crm status update failed", failure?.code || failure?.name || "error");
      });
  }

  // eslint-disable-next-line no-console
  console.log(`[lead-hub] lead saved id=${leadRow.id}`);
});

app.use(respondeErrores);

ensureSchema()
  .then(async () => {
    try {
      const requeued = await contactOutbox.requeueAuthDeadLetters();
      if (requeued) console.log(`[lead-hub] crm contact outbox requeued_auth=${requeued}`);
    } catch (error) {
      console.warn("[lead-hub] crm contact outbox requeue failed", error?.name || "error");
    }
    app.listen(PORT, () => {
      // eslint-disable-next-line no-console
      console.log(`[lead-hub] listening on :${PORT}`);
    });
    // El plazo de borrado se cumple aunque el portal tenga los avisos apagados.
    const borraAvisosViejos = () => alerts.purge().catch((error) => console.warn("[lead-hub] alerts purge failed", error?.code || error?.name || "error"));
    borraAvisosViejos();
    setInterval(borraAvisosViejos, 6 * 60 * 60_000).unref();
    if (CRM_OUTBOX_WORKER_INTERVAL_MS > 0) {
      let running = false;
      const timer = setInterval(async () => {
        if (running) return;
        running = true;
        try {
          const purged = await contactOutbox.purgeExpired(CRM_OUTBOX_RETRY_TTL_HOURS, CRM_OUTBOX_DLQ_TTL_HOURS);
          const results = await contactOutbox.retryDue(25);
          if (results.length) console.log(`[lead-hub] crm contact outbox processed=${results.length}`);
          if (purged.retry || purged.dead_letter) console.log(`[lead-hub] crm contact outbox expired=${purged.retry + purged.dead_letter}`);
          if (SLACK_WEBHOOK_URL) await contactOutbox.alertDeadLetters(postToSlack, 100);
        } catch (error) {
          console.warn("[lead-hub] crm contact outbox worker failed", error?.name || "error");
        } finally {
          running = false;
        }
      }, CRM_OUTBOX_WORKER_INTERVAL_MS);
      timer.unref();
    }
  })
  .catch((error) => {
    // eslint-disable-next-line no-console
    console.error("[lead-hub] failed to start:", error);
    process.exit(1);
  });
