import crypto from "crypto";

// Avisos por correo del portal: «avísame si sale una casa así» y «avísame si baja de precio».
//
// Aquí solo se guardan; quién encaja con qué y el envío los hace el portal, que es quien
// lee los anuncios. Nada se envía hasta que la persona confirma desde su propio correo, y
// al darse de baja se borra todo lo suyo.

export const MAX_AVISOS_POR_PERSONA = 20;
export const MAX_CORREOS_DE_CONFIRMACION = 4;
const TIPOS = new Set(["busqueda", "precio"]);

const texto = (v, max) => String(v ?? "").trim().slice(0, max);

export function normalizeEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[a-z0-9-]{2,}$/.test(email) ? email : "";
}

/** `{ id del anuncio: último precio que conoce la persona }`. */
export function normalizeSeen(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entradas = Object.entries(value);
  if (entradas.length > 1000) return null;
  const visto = {};
  for (const [id, precio] of entradas) {
    const n = Number(precio);
    if (!/^[\w.-]{1,80}$/.test(id) || id === "__proto__" || !Number.isFinite(n) || n < 0) return null;
    visto[id] = n;
  }
  return visto;
}

export function normalizeAlert(body) {
  const b = body && typeof body === "object" ? body : {};
  const alert = {
    email: normalizeEmail(b.email),
    kind: TIPOS.has(b.kind) ? b.kind : "",
    criteria: String(b.criteria ?? "").trim(),
    label: texto(b.label, 200),
    seen: normalizeSeen(b.seen),
    privacyVersion: texto(b.privacy_version, 80),
  };
  const ok = alert.email && alert.kind && alert.criteria.length <= 2000 && alert.label && alert.seen && alert.privacyVersion;
  return ok ? alert : null;
}

export async function ensureAlertsSchema(pool) {
  await pool.query(`
    create table if not exists public.portal_alert_people (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      email text not null unique,
      token text not null unique,
      version integer not null default 0,
      last_sent_at timestamptz
    );
  `);
  await pool.query(`
    create table if not exists public.portal_alerts (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      person_id bigint not null references public.portal_alert_people(id) on delete cascade,
      kind text not null,
      criteria text not null,
      label text not null,
      seen jsonb not null default '{}'::jsonb,
      status text not null default 'pending',
      privacy_version text not null,
      agency_contact boolean not null default false,
      confirmation_sent_at timestamptz not null default now(),
      confirmed_at timestamptz,
      unique (person_id, kind, criteria)
    );
  `);
}

export function createAlerts(pool) {
  async function enTransaccion(tarea) {
    const client = await pool.connect();
    // Mientras la conexión está prestada, el pool no atiende sus errores: si PostgreSQL la
    // corta a medias, Node pararía el hub. La consulta en curso ya falla por su cuenta.
    let cortada = null;
    const alCortarse = (error) => { cortada = error; };
    client.on("error", alCortarse);
    try {
      await client.query("begin");
      const resultado = await tarea(client);
      await client.query("commit");
      return resultado;
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    } finally {
      // Una conexión rota se descarta y no vuelve al pool.
      client.release(cortada || undefined);
      client.off("error", alCortarse);
    }
  }

  const personaDe = async (db, token) =>
    /^[\w-]{20,100}$/.test(String(token || ""))
      ? (await db.query("select id, email from public.portal_alert_people where token = $1;", [token])).rows[0] || null
      : null;

  const borraSiNoQuedan = (db, personId) =>
    db.query("delete from public.portal_alert_people p where p.id = $1 and not exists (select 1 from public.portal_alerts a where a.person_id = p.id);", [personId]);

  return {
    /** Deja el aviso pendiente. `send` dice si hay que mandar el correo de confirmación. */
    create(alert) {
      return enTransaccion(async (db) => {
        // El `do update` bloquea la fila: dos peticiones a la vez no se saltan los topes.
        const person = (await db.query(
          `insert into public.portal_alert_people(email, token) values ($1, $2)
           on conflict (email) do update set email = excluded.email returning id, token;`,
          [alert.email, crypto.randomBytes(24).toString("base64url")],
        )).rows[0];
        const suyos = (await db.query(
          "select id, kind, criteria, status, confirmation_sent_at > now() - interval '24 hours' as reciente from public.portal_alerts where person_id = $1;",
          [person.id],
        )).rows;
        const mismo = suyos.find((a) => a.kind === alert.kind && a.criteria === alert.criteria);
        if (mismo?.status === "active") return { send: false, reason: "already_active" };
        if (!mismo && suyos.length >= MAX_AVISOS_POR_PERSONA) return { send: false, reason: "too_many" };
        // Cualquiera puede escribir el correo de otro: que no sirva para llenarle el buzón.
        if (suyos.filter((a) => a.reciente).length >= MAX_CORREOS_DE_CONFIRMACION || mismo?.reciente) {
          return { send: false, reason: "recently_sent" };
        }
        const { rows } = await db.query(
          `insert into public.portal_alerts(person_id, kind, criteria, label, seen, privacy_version)
           values ($1, $2, $3, $4, $5, $6)
           on conflict (person_id, kind, criteria) do update set
             label = excluded.label, seen = excluded.seen, privacy_version = excluded.privacy_version,
             confirmation_sent_at = now()
           returning id;`,
          [person.id, alert.kind, alert.criteria, alert.label, JSON.stringify(alert.seen), alert.privacyVersion],
        );
        return { send: true, id: String(rows[0].id), token: person.token };
      });
    },

    /** El correo de confirmación no salió: se olvida para poder pedirlo otra vez. */
    discard(id) {
      return enTransaccion(async (db) => {
        const { rows } = await db.query("delete from public.portal_alerts where id = $1 and status = 'pending' returning person_id;", [id]);
        if (rows[0]) await borraSiNoQuedan(db, rows[0].person_id);
        return rows.length > 0;
      });
    },

    /**
     * `agencyContact`: si la agencia puede además escribirle. Se pregunta aquí y no al pedir
     * el aviso, porque aquí ya sabemos que quien contesta es quien recibe ese correo.
     */
    async confirm(token, id, agencyContact = false) {
      const person = await personaDe(pool, token);
      if (!person) return false;
      const { rowCount } = await pool.query(
        "update public.portal_alerts set status = 'active', confirmed_at = coalesce(confirmed_at, now()), agency_contact = agency_contact or $3 where id = $1 and person_id = $2;",
        [id, person.id, agencyContact === true],
      );
      return rowCount > 0;
    },

    /** Retira el permiso para que la agencia le escriba, sin perder los avisos. */
    async withdrawContact(token) {
      const person = await personaDe(pool, token);
      if (!person) return false;
      await pool.query("update public.portal_alerts set agency_contact = false where person_id = $1;", [person.id]);
      return true;
    },

    async list(token) {
      const person = await personaDe(pool, token);
      if (!person) return null;
      const { rows } = await pool.query(
        "select id::text, kind, criteria, label, status, agency_contact from public.portal_alerts where person_id = $1 order by id;",
        [person.id],
      );
      return { email: person.email, alerts: rows };
    },

    /** Quita un aviso o, sin `id`, todos. Sin avisos no queda nada de la persona. */
    remove(token, id = null) {
      return enTransaccion(async (db) => {
        const person = await personaDe(db, token);
        if (!person) return false;
        if (id) {
          await db.query("delete from public.portal_alerts where person_id = $1 and id = $2;", [person.id, id]);
          await borraSiNoQuedan(db, person.id);
        } else {
          await db.query("delete from public.portal_alert_people where id = $1;", [person.id]);
        }
        return true;
      });
    },

    /** Personas con avisos confirmados a las que ya se puede escribir. */
    async due(waitHours) {
      const { rows } = await pool.query(
        `select p.id::text, p.email, p.token, p.version, p.last_sent_at,
                json_agg(json_build_object('id', a.id::text, 'kind', a.kind, 'criteria', a.criteria, 'label', a.label, 'seen', a.seen) order by a.id) as alerts
         from public.portal_alert_people p join public.portal_alerts a on a.person_id = p.id
         where a.status = 'active' and (p.last_sent_at is null or p.last_sent_at <= now() - make_interval(secs => $1))
         group by p.id order by p.id limit 5000;`,
        [waitHours * 3600],
      );
      return rows;
    },

    /**
     * Apunta lo que se va a contar ANTES de enviarlo. Si otro proceso se adelantó, la
     * versión no coincide y devuelve `false`: nadie recibe el mismo correo dos veces.
     * También sirve para deshacerlo si el correo no sale (`lastSentAt` es el de antes).
     */
    claim({ personId, version, seen, sent, lastSentAt }) {
      return enTransaccion(async (db) => {
        const { rowCount } = await db.query(
          `update public.portal_alert_people set version = version + 1,
             last_sent_at = case when $3 then now() else $4::timestamptz end
           where id = $1 and version = $2;`,
          [personId, version, sent, lastSentAt],
        );
        if (!rowCount) return false;
        for (const [id, visto] of Object.entries(seen)) {
          await db.query("update public.portal_alerts set seen = $3 where id = $1 and person_id = $2;", [id, personId, JSON.stringify(visto)]);
        }
        return true;
      });
    },

    /** Lo que nadie confirmó se borra a los 7 días; lo confirmado, al año. */
    purge() {
      return enTransaccion(async (db) => {
        const { rowCount } = await db.query(
          `delete from public.portal_alerts
           where (status = 'pending' and confirmation_sent_at < now() - interval '7 days')
              or (status = 'active' and confirmed_at < now() - interval '1 year');`,
        );
        await db.query("delete from public.portal_alert_people p where not exists (select 1 from public.portal_alerts a where a.person_id = p.id);");
        return rowCount;
      });
    },

    /** Para el admin: qué busca la gente. El correo, solo de quien aceptó que le escriban. */
    async summary() {
      const [totales, demanda, contactos] = await Promise.all([
        pool.query("select count(*)::int as avisos, count(distinct person_id)::int as personas from public.portal_alerts where status = 'active';"),
        pool.query("select kind, label, count(*)::int as personas from public.portal_alerts where status = 'active' group by kind, label order by personas desc, label limit 50;"),
        pool.query(
          `select p.email, a.kind, a.label, a.confirmed_at from public.portal_alerts a join public.portal_alert_people p on p.id = a.person_id
           where a.status = 'active' and a.agency_contact order by a.confirmed_at desc limit 200;`,
        ),
      ]);
      return { ...totales.rows[0], demanda: demanda.rows, contactos: contactos.rows };
    },
  };
}
