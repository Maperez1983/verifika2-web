import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import net from "node:net";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const listingId = "qa-listing-001";
// Contraseñas solo para esta prueba: el portal que se levanta aquí habla con un CRM
// simulado, así que vale cualquier valor. Nunca pongas aquí una contraseña real.
const adminPassword = process.env.QA_ADMIN_PASSWORD || `qa-admin-${randomBytes(8).toString("hex")}`;
const portalPassword = process.env.QA_PORTAL_PASSWORD || `qa-portal-${randomBytes(8).toString("hex")}`;
const sessionSecret = randomBytes(24).toString("hex");
const hubToken = "qa-token";

const listing = {
  id: listingId,
  titulo: "Piso QA verificado",
  direccion: "Calle QA 10",
  poblacion: "Málaga",
  provincia: "Málaga",
  zona: "Centro",
  tipo_operacion: "venta",
  tipo_inmueble: "piso",
  precio: 245000,
  habitaciones: 3,
  banos: 2,
  m2: 120.5,
  subtipologia: "3 dormitorios",
  // El final imita un anuncio con HTML dentro: la ficha no debe dejar que cierre el JSON-LD.
  descripcion: "Inmueble QA con documentación revisada y seguimiento trazable. </script><img src=x onerror=alert(1)>",
  publicado_at: "2026-06-05T10:00:00Z",
  certificado: 1,
  caracteristicas: [{ clave: "terraza", etiqueta: "Terraza" }],
  bajada_precio: { desde: 260000, hasta: 245000, rebaja: 15000 },
  video_url: "https://www.youtube.com/watch?v=abcDEF12345",
  tour_virtual_url: "https://tour.example.test/piso",
  lat: 36.7213,
  lon: -4.4214,
};

// Fotos del CRM simulado: cada posición manda a un fichero con un enlace firmado nuevo.
const fotos = { orden: ["a", "b"], consultas: 0, descargas: 0 };
const ficheros = {
  a: await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#aa3322" } }).jpeg().toBuffer(),
  b: await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#2233aa" } }).jpeg().toBuffer(),
};

// Lead-hub de los avisos, en memoria. Las reglas de verdad (topes, permisos, borrado) se
// prueban contra PostgreSQL en lead-hub/test/alerts.postgres.test.js.
const otrosAnuncios = [];
const avisos = { personas: [], siguiente: 1, altas: [] };
const rutasDeAvisos = {
  "/v1/alerts": (b) => {
    avisos.altas.push(b);
    let p = avisos.personas.find((x) => x.email === b.email);
    if (!p) avisos.personas.push(p = { id: String(avisos.siguiente++), email: b.email, token: randomBytes(24).toString("base64url"), version: 0, last_sent_at: null, alerts: [] });
    const a = { id: String(avisos.siguiente++), kind: b.kind, criteria: b.criteria, label: b.label, seen: b.seen, status: "pending" };
    p.alerts.push(a);
    return { ok: true, send: true, id: a.id, token: p.token };
  },
  "/v1/alerts/list": (b) => {
    const p = avisos.personas.find((x) => x.token === b.token);
    return p ? { ok: true, email: p.email, alerts: p.alerts } : null;
  },
  "/v1/alerts/confirm": (b) => {
    const a = avisos.personas.find((x) => x.token === b.token)?.alerts.find((x) => x.id === b.id);
    if (!a) return null;
    a.status = "active";
    a.agency_contact = b.agency_contact;
    return { ok: true };
  },
  "/v1/alerts/withdraw-contact": (b) => {
    const p = avisos.personas.find((x) => x.token === b.token);
    if (!p) return null;
    for (const a of p.alerts) a.agency_contact = false;
    return { ok: true };
  },
  "/v1/alerts/remove": (b) => {
    const p = avisos.personas.find((x) => x.token === b.token);
    if (!p) return null;
    p.alerts = b.id ? p.alerts.filter((a) => a.id !== b.id) : [];
    if (!p.alerts.length) avisos.personas = avisos.personas.filter((x) => x !== p);
    return { ok: true };
  },
  "/v1/alerts/discard": () => ({ ok: true }),
  "/v1/alerts/due": () => ({ ok: true, people: avisos.personas.map((p) => ({ ...p, alerts: p.alerts.filter((a) => a.status === "active") })).filter((p) => p.alerts.length) }),
  "/v1/alerts/claim": (b) => {
    const p = avisos.personas.find((x) => x.id === b.person_id);
    if (!p || p.version !== b.version) return { ok: false };
    p.version += 1;
    for (const a of p.alerts) if (b.seen[a.id]) a.seen = b.seen[a.id];
    return { ok: true };
  },
};

// Servidor de correo de mentira: guarda lo que le llega y no lo manda a ningún sitio.
const buzon = { correos: [], rechaza: false };
function servidorDeCorreo() {
  return net.createServer((c) => {
    let datos = null;
    let resto = "";
    c.write("220 qa\r\n");
    c.on("error", () => {});
    c.on("data", (trozo) => {
      resto += trozo.toString("utf8");
      for (let i; (i = resto.indexOf("\r\n")) >= 0; ) {
        const linea = resto.slice(0, i);
        resto = resto.slice(i + 2);
        if (datos !== null) {
          if (linea === ".") {
            buzon.correos.push(datos);
            datos = null;
            c.write("250 ok\r\n");
          } else datos += `${linea}\n`;
        } else if (/^DATA/i.test(linea)) {
          datos = "";
          c.write("354 sigue\r\n");
        } else if (/^RCPT/i.test(linea) && buzon.rechaza) c.write("451 ahora no\r\n");
        else if (/^QUIT/i.test(linea)) c.end("221 adios\r\n");
        else c.write("250 ok\r\n");
      }
    });
  });
}
// Deshace el «quoted-printable» de los correos para poder leerlos.
const legible = (correo) => {
  const bytes = correo.replace(/=\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return Buffer.from(bytes, "latin1").toString("utf8");
};
async function espera(condicion, mensaje, ms = 12000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin && !condicion()) await delay(100);
  assert(condicion(), mensaje);
}

const captured = {
  leads: [],
  accesos: new Set(),
  descartes: 0,
  buyerVerify: [],
  ownerVerify: [],
  consents: [],
  crmContacts: [],
  operationServices: [],
};

let checks = 0;
let recorridoActual = "";

function assert(condition, message) {
  checks += 1;
  if (!condition) throw new Error(`[${recorridoActual}] ${message}`);
}

function recorrido(nombre) {
  recorridoActual = nombre;
  console.log(`· ${nombre}`);
}

function json(res, status, payload) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : null;
}

function createMockServer() {
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://mock.local");
    const auth = req.headers.authorization || "";

    if (url.pathname.startsWith("/v1/") && auth !== `Bearer ${hubToken}`) {
      return json(res, 401, { ok: false, error: "unauthorized" });
    }

    if (url.pathname === "/api/portal_inmueble_foto") {
      fotos.consultas += 1;
      const fichero = url.searchParams.get("id") === listingId ? fotos.orden[Number(url.searchParams.get("n"))] : null;
      if (!fichero) return json(res, 404, { error: "No hay foto" });
      res.writeHead(302, { location: `/almacen/${fichero}.jpg?firma=${fotos.consultas}` });
      return res.end();
    }
    if (url.pathname.startsWith("/almacen/")) {
      fotos.descargas += 1;
      res.writeHead(200, { "content-type": "image/jpeg" });
      return res.end(ficheros[url.pathname.slice(9, 10)]);
    }

    if (rutasDeAvisos[url.pathname] && req.method === "POST") {
      const r = rutasDeAvisos[url.pathname](await readJson(req));
      return json(res, r ? 200 : 404, r || { ok: false });
    }
    if (url.pathname === "/v1/alerts/summary") {
      return json(res, 200, { ok: true, avisos: 1, personas: 1, demanda: [{ kind: "busqueda", label: "Piso · hasta 300.000 €", personas: 1 }], contactos: [] });
    }

    if (url.pathname === "/api/portal_inmuebles") {
      return json(res, 200, { listings: [listing, ...otrosAnuncios] });
    }

    if (url.pathname === "/api/portal_inmueble") {
      const id = url.searchParams.get("id");
      return json(res, id === listingId ? 200 : 404, id === listingId ? { listing } : { error: "not_found" });
    }

    if (url.pathname === "/api/portal_contacto_aviso") {
      const id = url.searchParams.get("id");
      return json(res, id === listingId ? 200 : 404, id === listingId ? {
        version: "qa-privacy-v1",
        parrafos: ["Responsable del tratamiento: Grupo Modernia, NIF B00000000."],
      } : { error: "not_found" });
    }

    if (url.pathname === "/api/portal_contacto" && req.method === "POST") {
      const body = await readJson(req);
      captured.crmContacts.push(body);
      return json(res, 200, { ok: true });
    }

    // El portal ya no llama al CRM al vuelo: deja el contacto en la cola duradera del
    // lead-hub, que lo entrega al CRM. Sin esto la prueba daba «crm_failed».
    if (url.pathname === "/v1/crm-contacts" && req.method === "POST") {
      const body = await readJson(req);
      captured.crmContacts.push(body);
      return json(res, 200, { ok: true });
    }

    if (url.pathname === "/v1/leads" && req.method === "POST") {
      const body = await readJson(req);
      captured.leads.push(body);
      return json(res, 200, { ok: true });
    }

    if (url.pathname === "/v1/buyers/create_code" && req.method === "POST") return json(res, 200, { ok: true, code: "CB-AG-2026" });

    // Como el lead-hub: el código solo sale al crear el acceso.
    if (url.pathname === "/v1/buyers/access" && req.method === "POST") {
      const { email } = await readJson(req);
      const nuevo = !captured.accesos.has(email);
      if (nuevo) captured.accesos.add(email);
      return json(res, 200, nuevo ? { ok: true, code: "CB-QA-2026" } : { ok: true });
    }
    if (url.pathname === "/v1/buyers/access/discard" && req.method === "POST") {
      const { email, code } = await readJson(req);
      captured.descartes += 1;
      return json(res, 200, { ok: code === "CB-QA-2026" && captured.accesos.delete(email) });
    }

    if (url.pathname === "/v1/buyers/verify" && req.method === "POST") {
      const body = await readJson(req);
      captured.buyerVerify.push(body);
      const ok = body?.contact === "buyer@example.com" && body?.code === "CB-QA-2026";
      return json(res, ok ? 200 : 403, ok ? { buyer: { id: "buyer-qa", contact: "buyer@example.com", services: [] } } : { error: "invalid" });
    }

    if (url.pathname === "/v1/leads/recent") {
      return json(res, 200, {
        leads: captured.leads.map((lead, index) => ({
          id: `lead-${index + 1}`,
          created_at: "2026-06-05T10:00:00Z",
          persona: lead?.persona || "comprador",
          intent: lead?.intent || "info",
          contact: lead?.contact || lead?.email || lead?.phone || "",
          name: lead?.name || null,
          listing_id: lead?.listing?.id || null,
          listing_title: lead?.listing?.title || null,
          listing_city: lead?.listing?.city || null,
          crm_status: "sent",
          crm_error: null,
        })),
      });
    }

    if (url.pathname === "/v1/buyers/leads") {
      return json(res, 200, {
        leads: [
          {
            id: "lead-qa",
            created_at: "2026-06-05T10:00:00Z",
            intent: "info",
            contact: "buyer@example.com",
            name: "Buyer QA",
            note: "Motivo: documentacion",
            listing_id: listingId,
            listing_title: listing.titulo,
            listing_city: listing.poblacion,
            status: "contacted",
            scheduled_at: null,
            outcome: null,
            outcome_note: null,
          },
        ],
      });
    }

    if (url.pathname === "/v1/buyers") {
      return json(res, 200, {
        buyers: [
          {
            id: "buyer-qa",
            created_at: "2026-06-05T10:00:00Z",
            updated_at: "2026-06-05T10:00:00Z",
            name: "Buyer QA",
            contact: "buyer@example.com",
            services: [],
            status: "active",
          },
        ],
      });
    }

    if (url.pathname === "/v1/owners/verify" && req.method === "POST") {
      const body = await readJson(req);
      captured.ownerVerify.push(body);
      const ok = body?.code === "V2-QA-2026";
      return json(res, ok ? 200 : 403, ok ? { owner: { id: "owner-qa", listing_ids: [listingId], services: [] } } : { error: "invalid" });
    }

    if (url.pathname === "/v1/owners") {
      return json(res, 200, {
        owners: [
          {
            id: "owner-qa",
            created_at: "2026-06-05T10:00:00Z",
            name: "Owner QA",
            contact: "owner@example.com",
            listing_ids: [listingId],
            services: [],
            status: "active",
          },
        ],
      });
    }

    if (url.pathname === "/v1/consents/status") {
      const persona = url.searchParams.get("persona");
      const subjectId = url.searchParams.get("subject_id");
      const accepted = captured.consents.some((item) => item?.persona === persona && item?.subject_id === subjectId);
      return json(res, 200, { ok: true, accepted, consent: accepted ? { id: "consent-qa" } : null });
    }

    if (url.pathname === "/v1/consents" && req.method === "POST") {
      const body = await readJson(req);
      captured.consents.push(body);
      return json(res, 200, { ok: true, consent: { id: `consent-${captured.consents.length}`, ...body } });
    }

    if (url.pathname === "/v1/operation_services" && req.method === "GET") {
      const listing = url.searchParams.get("listing_id");
      const subjectType = url.searchParams.get("subject_type");
      const subjectContact = url.searchParams.get("subject_contact");
      const status = url.searchParams.get("status");
      const serviceName = url.searchParams.get("service");
      const services = captured.operationServices.filter((service) => {
        if (listing && service.listing_id !== listing) return false;
        if (subjectType && service.subject_type !== subjectType) return false;
        if (subjectContact && service.subject_contact !== subjectContact) return false;
        if (status && service.status !== status) return false;
        if (serviceName && service.service !== serviceName) return false;
        return true;
      });
      return json(res, 200, { ok: true, services });
    }

    if (url.pathname === "/v1/operation_services/summary") {
      const open = captured.operationServices.filter((service) => ["active", "in_review", "requested"].includes(service.status));
      return json(res, 200, {
        ok: true,
        summary: {
          total: captured.operationServices.length,
          open: open.length,
          tracking_open: open.filter((service) => service.service === "purchase_tracking").length,
          verification_open: open.filter((service) => String(service.service).startsWith("document_verification")).length,
          buyer_open: open.filter((service) => service.subject_type === "buyer").length,
          owner_open: open.filter((service) => service.subject_type === "owner").length,
        },
        by_status: [],
      });
    }

    if (url.pathname === "/v1/operation_services" && req.method === "POST") {
      const body = await readJson(req);
      captured.operationServices = captured.operationServices.filter(
        (service) =>
          !(
            service.listing_id === body?.listing_id &&
            service.subject_type === body?.subject_type &&
            service.subject_contact === body?.subject_contact &&
            service.service === body?.service
          ),
      );
      captured.operationServices.push({
        id: `svc-${captured.operationServices.length + 1}`,
        created_at: "2026-06-05T10:00:00Z",
        updated_at: "2026-06-05T10:00:00Z",
        ...body,
      });
      return json(res, 200, { ok: true, service: captured.operationServices.at(-1) });
    }

    if (url.pathname === "/v1/service_audit") {
      return json(res, 200, {
        ok: true,
        audit: captured.operationServices.map((service, index) => ({
          id: `audit-${index + 1}`,
          created_at: "2026-06-05T10:00:00Z",
          listing_id: service.listing_id,
          subject_type: service.subject_type,
          subject_contact: service.subject_contact,
          service: service.service,
          action: "service_status",
          status: service.status,
          actor: "admin",
          note: service.note || null,
        })),
      });
    }

    if (url.pathname === "/v1/qa/summary") {
      return json(res, 200, {
        ok: true,
        summary: {
          leads: captured.leads.length,
          buyers: 1,
          owners: 1,
          operation_services: captured.operationServices.length,
          consents: captured.consents.length,
        },
      });
    }

    if (url.pathname === "/v1/qa/archive" && req.method === "POST") {
      const body = await readJson(req);
      if (body?.confirm !== "ARCHIVE_QA") return json(res, 400, { ok: false, error: "missing_confirmation" });
      const services = captured.operationServices.length;
      captured.operationServices = captured.operationServices.map((service) => ({ ...service, status: "cancelled", note: "Archivado QA" }));
      return json(res, 200, {
        ok: true,
        archived: {
          operation_services: services,
          buyers: 1,
          owners: 1,
          leads: captured.leads.length,
        },
      });
    }

    if (url.pathname === "/v1/metrics") {
      return json(res, 200, {
        ok: true,
        metrics: { views: 12, last_view_at: "2026-06-05T10:00:00Z" },
        counts: { leads_total: 3, leads_info: 1, leads_visita: 1, leads_oferta: 1 },
      });
    }

    if (url.pathname === "/v1/metrics/timeseries") {
      return json(res, 200, {
        points: Array.from({ length: 14 }, (_, i) => ({
          day: `2026-05-${String(22 + i).padStart(2, "0")}`,
          views: i + 1,
          leads: i % 2,
          visits: i % 3 === 0 ? 1 : 0,
          info: i % 2,
          offers: i % 7 === 0 ? 1 : 0,
        })),
      });
    }

    if (url.pathname === "/v1/config") {
      return json(res, 200, {
        ok: true,
        hubConfigured: true,
        slackConfigured: true,
        databaseConfigured: true,
        crmConfigured: true,
      });
    }

    if (url.pathname === "/v1/documents" || url.pathname === "/v1/milestones" || url.pathname === "/v1/signatures") {
      return json(res, 200, { documents: [], milestones: [], signatures: [] });
    }

    return json(res, 404, { error: "not_found", path: url.pathname });
  });
}

async function freePort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  server.close();
  await once(server, "close");
  return port;
}

async function waitFor(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function cookieFrom(response, name) {
  const raw = response.headers.get("set-cookie") || "";
  const match = raw.match(new RegExp(`${name}=([^;]+)`));
  return match ? `${name}=${match[1]}` : "";
}

async function get(baseUrl, path, cookie = "") {
  return fetch(`${baseUrl}${path}`, {
    redirect: "manual",
    headers: cookie ? { cookie } : undefined,
  });
}

async function postForm(baseUrl, path, fields, cookie = "") {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    redirect: "manual",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      ...(cookie ? { cookie } : {}),
    },
    body: new URLSearchParams(fields),
  });
}

// ---------------------------------------------------------------------------
// Recorridos de usuario. Cada uno sigue lo que hace una persona de principio a
// fin, incluidos sus errores típicos. Si cambias un recorrido del producto,
// cambia aquí su caso (ver CLAUDE.md).
// ---------------------------------------------------------------------------

async function recorridoPublico(ctx) {
  const { baseUrl } = ctx;
  recorrido("Visitante: páginas públicas");
  const publicRoutes = [
    ["/", "¿Qué casa te apetece mirar hoy?"],
    ["/", "Piso QA verificado"],
    ["/plataforma", "Portal inmobiliario premium"],
    ["/descubrir", "Descubrir inmuebles"],
    ["/guardados", "Tus guardados"],
    // Con una sola casa publicada no hay reto, y la página lo dice en vez de romperse.
    ["/adivina", "Ahora mismo no podemos preparar el juego"],
    ["/como-funciona", "Del CRM a la venta"],
    ["/seguridad-juridica", "Menos incertidumbre documental"],
    ["/compradores", "Experiencia comprador"],
    ["/propietarios", "Control 360"],
    ["/profesionales", "Para inmobiliarias"],
    ["/verificacion", "Qué comprobamos de cada anuncio"],
    ["/certificacion", "Dossier Verifika2"],
    ["/publicar", "Comprobaciones a la vista"],
    ["/dossier-verifika2", "Dossier Verifika2"],
  ];
  // Verifika2 no verifica ni certifica inmuebles: enseña qué consta y qué falta.
  const promesasDeMas = /(inmuebles?|anuncios?|portal|portal inmobiliario) verificados?\b|certificación (de idoneidad|premium)|sello premium/i;
  for (const [path, expected] of publicRoutes) {
    const res = await get(baseUrl, path);
    const html = await res.text();
    assert(res.status === 200, `${path} should return 200, got ${res.status}`);
    assert(html.includes(expected), `${path} should include "${expected}"`);
    const promesa = html.match(promesasDeMas)?.[0];
    assert(!promesa, `${path} promete más de lo que se comprueba: «${promesa}»`);
  }
  for (const path of ["/privacidad", "/aviso-legal", "/cookies"]) {
    const res = await get(baseUrl, path);
    assert(res.status === 200, `${path} (página legal) should return 200, got ${res.status}`);
  }
  const publicListingsRes = await get(baseUrl, "/inmuebles");
  assert(publicListingsRes.status === 200, "/inmuebles should be public even when the beta portal password is configured");

  // La contraseña beta del portal: mal escrita no entra; bien escrita (con espacios y
  // caracteres invisibles al copiar y pegar) sí.
  const badPortal = await postForm(baseUrl, "/api/portal-auth", { password: "no-es-esta", next: "/inmuebles" });
  assert(!cookieFrom(badPortal, "v2_portal_auth"), "a wrong portal password must not set the portal cookie");
  assert(badPortal.status === 302 && (badPortal.headers.get("location") || "").includes("error=1"), "a wrong portal password should go back with error=1");
  const authRes = await postForm(baseUrl, "/api/portal-auth", {
    password: ` ${portalPassword}\u200B `,
    next: "/inmuebles",
  });
  assert(authRes.status === 302, "portal auth should redirect after success");
  const portalCookie = cookieFrom(authRes, "v2_portal_auth");
  assert(portalCookie, "portal auth should set v2_portal_auth cookie");
  ctx.portalCookie = portalCookie;
}

async function recorridoFotos({ baseUrl }) {
  recorrido("Fotos: pesan poco, se guardan y desaparecen cuando el CRM las retira");
  const pide = (n, w = 480, id = listingId, headers) => fetch(`${baseUrl}/api/foto?id=${id}&n=${n}&w=${w}`, { headers });
  const color = async (res) => (await sharp(Buffer.from(await res.arrayBuffer())).stats()).dominant;

  const varias = await Promise.all([pide(0), pide(0), pide(0)]);
  assert(varias.every((r) => r.status === 200 && r.headers.get("content-type") === "image/webp"), "la foto debe salir en webp");
  assert(fotos.descargas === 1, `tres visitas a la vez deben bajar el original una vez, no ${fotos.descargas}`);
  const medida = await sharp(Buffer.from(await varias[0].arrayBuffer())).metadata();
  assert(medida.width === 480, `la foto debe medir 480 de ancho, no ${medida.width}`);
  const etiqueta = varias[0].headers.get("etag");
  assert((await pide(0, 480, listingId, { "if-none-match": etiqueta })).status === 304, "la misma foto no se vuelve a mandar");

  await delay(400);
  assert((await pide(0)).status === 200 && fotos.descargas === 1, "pasada la consulta, la copia sigue valiendo aunque cambie la firma");

  // La agencia oculta la primera: la segunda pasa a ser la 0 y la 1 deja de existir.
  assert((await pide(1)).status === 200, "la segunda foto debe verse");
  fotos.orden = ["b"];
  await delay(400);
  const nueva = await color(await pide(0));
  assert(nueva.b > nueva.r, "tras ocultar la primera no se puede seguir enseñando");
  assert((await pide(1)).status === 404, "una posición retirada debe dar 404");
  fotos.orden = [];
  await delay(400);
  assert((await pide(0)).status === 404, "un anuncio sin fotos públicas debe dar 404");
  fotos.orden = ["a", "b"];

  assert((await pide(0, 481)).status === 400, "solo valen los anchos de la lista");
  assert((await pide("-1")).status === 400, "la posición debe ser un número");
  assert((await pide(0, 480, encodeURIComponent("../x"))).status === 400, "un id raro no llega al CRM");
}

async function recorridoAvisos({ baseUrl }) {
  recorrido("Avisos: pide uno, lo confirma, recibe lo nuevo y se da de baja");
  const version = (await (await get(baseUrl, "/publicar")).text()).match(/name="privacy_version" value="([^"]+)"/)?.[1];
  const pide = (cuerpo, cabeceras = {}) => fetch(`${baseUrl}/api/avisos`, {
    method: "POST",
    headers: { "content-type": "application/json", ...cabeceras },
    body: JSON.stringify({ email: "ana@example.test", acepta: true, privacidad: version, ...cuerpo }),
  });
  const formulario = (ruta, campos) => fetch(`${baseUrl}${ruta}`, { method: "POST", redirect: "manual", body: new URLSearchParams(campos) });
  const busqueda = { tipo: "busqueda", busqueda: "tipo=piso&hasta=300000&texto=Centro https://malo.example/x 600 123 456" };

  assert((await (await get(baseUrl, "/inmuebles")).text()).includes("Avísame de las nuevas"), "la lista debe ofrecer el aviso");
  assert((await (await get(baseUrl, `/inmuebles/${listingId}`)).text()).includes("Avísame si baja"), "la ficha debe ofrecer el aviso de precio");
  assert((await pide({ ...busqueda, acepta: false })).status === 400, "sin aceptar la privacidad no se guarda");
  assert((await pide({ ...busqueda, privacidad: "vieja" })).status === 409, "con un aviso de privacidad viejo no se guarda");
  assert((await pide({ ...busqueda, email: "ana" })).status === 400, "un correo mal escrito se rechaza");
  assert((await pide(busqueda, { "content-type": "text/plain" })).status === 415, "otra web no puede pedirlo con un formulario");
  assert((await pide({ tipo: "precio", casas: ["no-existe"] })).status === 404, "no se vigila una casa que no está");
  assert(avisos.altas.length === 0 && buzon.correos.length === 0, "nada de lo anterior se guarda ni envía correos");

  buzon.rechaza = true;
  assert((await pide(busqueda)).status === 502, "si el correo no sale, se dice");
  buzon.rechaza = false;
  avisos.personas = [];
  assert((await pide(busqueda)).status === 200, "el aviso se guarda");
  const alta = avisos.altas.at(-1);
  assert(alta.privacy_version === version && !("agency_contact" in alta), "se guarda la versión aceptada, y nadie acepta el contacto por quien recibe el correo");
  assert(!/[./:]/.test(alta.label.replace("300.000", "")), `el texto no puede llevar enlaces: ${alta.label}`);
  assert(!alta.label.includes("123"), "ni teléfonos");
  assert(buzon.correos.length === 1, "llega un correo de confirmación");
  const enlace = new URL(legible(buzon.correos[0]).match(/http:\/\/\S+confirma=\d+/)[0]);
  const t = enlace.searchParams.get("t");
  const pagina = await get(baseUrl, enlace.pathname + enlace.search);
  assert((await pagina.text()).includes("Confirmar mi aviso"), "el enlace lleva al botón de confirmar");
  assert(avisos.personas[0].alerts[0].status === "pending", "abrir el enlace no confirma solo");
  const confirmado = await formulario("/api/avisos/confirmar", { t, id: enlace.searchParams.get("confirma") });
  assert(confirmado.status === 303 && confirmado.headers.get("location").includes("hecho=confirmado"), "el botón lo activa");

  await delay(1200);
  assert(buzon.correos.length === 1, "sin novedades no se escribe");
  otrosAnuncios.push({ ...listing, id: "qa-otro", titulo: "Local QA", tipo_inmueble: "local" }, { ...listing, id: "qa-nuevo", titulo: "Piso QA <b>nuevo</b>", zona: "Centro <b>", precio: 199000, bajada_precio: null });
  alta.seen[listingId] = 245000;
  avisos.personas[0].alerts[0].criteria = "tipo=piso&hasta=300000";
  await espera(() => buzon.correos.length === 2, "al salir un piso que encaja se avisa");
  const correo = legible(buzon.correos[1]);
  assert(correo.includes("/inmuebles/qa-nuevo") && !correo.includes("qa-otro") && !correo.includes(`/inmuebles/${listingId}`), "solo cuenta lo nuevo que encaja");
  assert(!correo.slice(correo.indexOf("<!doctype")).includes("<b>"), "el texto del anuncio no puede meter HTML en el correo");
  assert(/^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/m.test(correo), "el programa de correo puede dar de baja con un clic");
  await delay(1200);
  assert(buzon.correos.length === 2, "lo mismo no se cuenta dos veces");

  // Bajada de precio, con el correo fallando la primera vez: se reintenta y llega una sola.
  assert((await pide({ tipo: "precio", casas: [listingId] })).status === 200, "se puede vigilar un precio");
  assert(avisos.personas[0].alerts[0].agency_contact === false, "sin marcar la casilla opcional, no hay contacto");
  await formulario("/api/avisos/confirmar", { t, id: avisos.personas[0].alerts[1].id, agencia: "1" });
  assert(avisos.personas[0].alerts[1].agency_contact === true, "quien la marca al confirmar, lo acepta");
  assert((await (await get(baseUrl, `/avisos?t=${t}`)).text()).includes("Que solo me lleguen los avisos"), "y lo puede retirar");
  assert((await formulario("/api/avisos/contacto", { t })).headers.get("location").includes("hecho=sin_contacto") && !avisos.personas[0].alerts[1].agency_contact, "se retira sin perder los avisos");
  buzon.rechaza = true;
  const antes = listing.precio;
  listing.precio = 239000;
  await delay(1500);
  assert(buzon.correos.length === 3, "con el correo caído no llega nada");
  buzon.rechaza = false;
  await espera(() => buzon.correos.length === 4, "al volver el correo, se avisa");
  assert(legible(buzon.correos[3]).includes("Ha bajado 6.000"), "dice cuánto ha bajado");
  listing.precio = antes;
  await delay(1200);
  assert(buzon.correos.length === 4, "una subida no se avisa");

  const lista = await (await get(baseUrl, `/avisos?t=${t}`)).text();
  assert(lista.includes("Bajada de precio: Piso QA verificado") && lista.includes("ana@example.test"), "la página enseña los avisos activos");
  assert((await (await get(baseUrl, "/avisos?t=otro")).text()).includes("No hay ningún aviso con este enlace"), "un enlace inventado no enseña nada");
  await formulario("/api/avisos/baja", { t, id: avisos.personas[0].alerts[0].id });
  assert(avisos.personas[0].alerts.length === 1, "se puede quitar uno solo");
  const baja = await fetch(`${baseUrl}/api/avisos/baja?t=${t}`, { method: "POST", body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }) });
  assert(baja.status === 200 && avisos.personas.length === 0, "la baja desde el programa de correo lo borra todo");
  otrosAnuncios.length = 0;
}

async function recorridoVideo({ baseUrl }) {
  recorrido("Ficha: vídeo y visita virtual");
  const html = await (await get(baseUrl, `/inmuebles/${listingId}`)).text();
  assert(html.includes("Vídeo y visita virtual"), "la ficha debe enseñar el vídeo y la visita");
  assert(!html.includes("<iframe"), "el reproductor no se carga hasta que se pide");
  assert(html.includes("https://tour.example.test/piso"), "una visita de otro sitio se enlaza");
}

async function recorridoCargas({ baseUrl }) {
  recorrido("Ficha: cargas según la nota simple");
  const ficha = async (cargas) => {
    listing.comprobaciones = [
      { clave: "registro", label: "Nota simple del Registro en la ficha", status: "ok" },
      { clave: "cargas", label: "Cargas según la nota simple", ...cargas },
    ];
    const html = await (await get(baseUrl, `/inmuebles/${listingId}`)).text();
    const visible = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!-- -->/g, "");
    return visible.slice(visible.indexOf('id="documentacion"'), visible.indexOf("Qué significa cada una"));
  };
  const insignia = (html, texto, color) => new RegExp(`bg-${color}-50[^>]*>${texto}<`).test(html.slice(html.indexOf("Cargas según")));

  const sin = await ficha({ status: "ok", detalle: "Sin cargas en la nota simple del 01/12/2026." });
  assert(insignia(sin, "Sin cargas", "emerald") && sin.includes("nota simple del 01/12/2026"), "sin cargas: visto bueno con la fecha de la nota");
  assert(sin.includes("pide una nota simple reciente"), "sin cargas: se avisa de que pueden cambiar");

  const con = await ficha({ status: "aviso", detalle: "Constan cargas en la nota simple del 01/12/2026. Pide el detalle a la agencia antes de reservar o firmar." });
  assert(insignia(con, "Con cargas", "red") && con.includes("Pide el detalle a la agencia"), "con cargas: se ve como aviso");
  assert(!insignia(con, "(Sin cargas|Consta)", "emerald"), "con cargas: nunca como visto bueno");

  const nada = await ficha({ status: "pending", detalle: "" });
  assert(insignia(nada, "Pendiente", "amber") && !nada.includes("lo apunta la agencia"), "sin nota simple: queda pendiente");
  delete listing.comprobaciones;
}

async function recorridoComprador(ctx) {
  const { baseUrl } = ctx;
  recorrido("Comprador: busca, pide información, entra a su área y ve su seguimiento");
  const { portalCookie } = ctx;

  const listingsRes = await get(baseUrl, "/inmuebles", portalCookie);
  const listingsHtml = await listingsRes.text();
  assert(listingsRes.status === 200, `/inmuebles authenticated should return 200, got ${listingsRes.status}`);
  assert(listingsHtml.includes("Piso QA verificado"), "/inmuebles should render CRM listing");
  assert(listingsHtml.includes("Grupo Modernia"), "/inmuebles should show publisher");
  // La subtipología repetía las habitaciones («3 habitaciones · … · 3 dormitorios») y
  // los metros salían con punto decimal.
  assert(!listingsHtml.includes("3 dormitorios"), "/inmuebles should not repeat rooms as subtype");
  assert(listingsHtml.includes("120,5 m²"), "/inmuebles should write decimal m² the Spanish way");

  // La frase libre se convierte en filtros: encuentra lo que cumple y no lo que se pasa.
  const frase = async (q) => (await get(baseUrl, `/inmuebles?q=${encodeURIComponent(q)}`)).text();
  assert((await frase("piso de 3 habitaciones con terraza en Málaga hasta 250.000")).includes("Quitar Hasta 250.000"), "/inmuebles should turn a sentence into filters");
  assert((await frase("piso de 3 habitaciones con terraza en Málaga hasta 250.000")).includes(`href="/inmuebles/${listingId}"`), "/inmuebles should find the listing that matches the sentence");
  for (const [q, chip] of [
    ["apartamento por 250.000 euros", "Hasta 250.000"], ["entre 100000 y 250,000", "Hasta 250.000"], ["dúplex barato con 1 baño", "1 o más baños"],
  ]) {
    const html = await frase(q);
    assert(html.includes(`Quitar ${chip}`) && html.includes(`href="/inmuebles/${listingId}"`), `/inmuebles should understand «${q}»`);
  }
  assert((await frase("chalet")).includes("Quitar Casa"), "/inmuebles should read chalet as casa");
  const caro = await frase("hasta 200 mil");
  assert(caro.includes("No hay nada con esos filtros") && !caro.includes(`href="/inmuebles/${listingId}"`), "/inmuebles should leave out listings above the maximum price");

  // Una lista compartida se ve sin tener nada guardado; un identificador inventado no rompe.
  const compartida = await (await get(baseUrl, `/guardados?lista=${listingId},no-existe`)).text();
  assert(compartida.includes("Te han enviado esta casa") && compartida.includes("ya no aparece en el portal"), "/guardados should show a shared list and say what is missing");

  const detailRes = await get(baseUrl, `/inmuebles/${listingId}`, portalCookie);
  const detailHtml = await detailRes.text();
  assert(detailRes.status === 200, "listing detail should return 200");
  assert(detailHtml.includes("Piso QA verificado"), "listing detail should render title");
  assert(detailHtml.includes("Ha bajado 15.000\u00a0€"), "listing detail should show the price drop recorded by the CRM");
  assert(detailHtml.includes("Qué quieres hacer"), "listing detail should render guided actions");
  assert(!detailHtml.includes("<img src=x onerror"), "listing detail must escape HTML from the listing text");
  assert(detailHtml.includes("application/ld+json"), "listing detail should keep its JSON-LD");

  const missingListing = await get(baseUrl, "/inmuebles/no-existe", portalCookie);
  assert(missingListing.status === 404, `an unknown listing should answer 404, got ${missingListing.status}`);

  const interestPage = await get(baseUrl, `/interes?listing=${listingId}&tipo=info&motivo=documentacion&next=/inmuebles/${listingId}`, portalCookie);
  const interestHtml = await interestPage.text();
  assert(interestPage.status === 200, "/interes should return 200");
  assert(interestHtml.includes("Pedir documentación"), "/interes should reflect guided motive");
  assert(interestHtml.includes("Resumen de la solicitud"), "/interes should render summary");
  assert(interestHtml.includes("Grupo Modernia, NIF B00000000"), "/interes should render the agency privacy notice");

  const interestForm = {
    listing: listingId,
    tipo: "info",
    motivo: "documentacion",
    nombre: "Buyer QA",
    telefono: "600000000",
    email: "buyer@example.com",
    mensaje: "Necesito nota simple",
    consent: "1",
    privacy_version: "qa-privacy-v1",
    event_id: "9b6fb5c0-1122-4c33-8444-556677889900",
    utm_source: "qa_campaign",
    next: `/inmuebles/${listingId}`,
  };

  // Sin aceptar la privacidad no se envía nada: ni al lead-hub ni al CRM.
  const leadsBefore = captured.leads.length;
  const contactsBefore = captured.crmContacts.length;
  const { consent: _omit, ...withoutConsent } = interestForm;
  const noConsent = await postForm(baseUrl, "/api/interes", { ...withoutConsent, event_id: "0a6fb5c0-1122-4c33-8444-556677889900" }, portalCookie);
  assert(noConsent.status === 302 && (noConsent.headers.get("location") || "").includes("error=missing_consent"), "interest without consent should go back with error=missing_consent");
  assert(captured.leads.length === leadsBefore && captured.crmContacts.length === contactsBefore, "interest without consent must not reach the lead-hub or the CRM");

  const leadRes = await postForm(baseUrl, "/api/interes", interestForm, portalCookie);
  assert(leadRes.status === 302, "interest POST should redirect");
  const leadLocation = leadRes.headers.get("location") || "";
  assert(leadLocation.includes("sent=1"), "interest POST should redirect with sent=1");
  // El código llega solo al correo: ni en la URL, ni en una cookie, ni en la página.
  const codigosPara = (email) => buzon.correos.map(legible).filter((c) => c.includes("Con este código entras") && c.includes(`To: ${email}`));
  await espera(() => codigosPara("buyer@example.com").length === 1, "the buyer code should arrive by email");
  const correoCodigo = codigosPara("buyer@example.com")[0];
  assert(correoCodigo.includes("CB-QA-2026") && correoCodigo.includes(`${baseUrl}/comprador/acceso`), "the email should carry the code and where to use it");
  assert(!correoCodigo.includes("Buyer QA") && !correoCodigo.includes("Necesito nota simple"), "the email must not carry text typed in the form");
  const paginaEnviada = async (res) => (await get(baseUrl, res.headers.get("location").replace(baseUrl, ""))).text();
  const sentHtml = await paginaEnviada(leadRes);
  assert(!`${leadLocation}${leadRes.headers.get("set-cookie") || ""}${sentHtml}`.includes("CB-QA-2026"), "the buyer code must not reach the browser");
  assert(!leadLocation.includes("buyer%40example.com") && !leadLocation.includes("buyer@example.com"), "the email must not travel in the URL");
  assert(sentHtml.includes("te enviaremos a él un código"), "the sent page should say the code goes to the email");

  // Repetir la solicitud responde igual y no envía otro código.
  const repetida = await postForm(baseUrl, "/api/interes", { ...interestForm, event_id: "1b6fb5c0-1122-4c33-8444-556677889900" }, portalCookie);
  assert(repetida.headers.get("location") === leadLocation, "a buyer who already has access should see the same answer");

  // Con solo un teléfono no se crea acceso: se dice a quién pedirlo.
  const soloTelefono = await postForm(baseUrl, "/api/interes", { ...interestForm, email: "", event_id: "2b6fb5c0-1122-4c33-8444-556677889900" }, portalCookie);
  assert((await paginaEnviada(soloTelefono)).includes("Si aún no lo tienes, pídelo en"), "a phone-only request should be told to ask the agency for the code");

  // Si el correo no sale, se deshace el acceso y la siguiente solicitud lo vuelve a intentar.
  const otra = (event_id) => postForm(baseUrl, "/api/interes", { ...interestForm, email: "otra@example.com", event_id }, portalCookie);
  buzon.rechaza = true;
  const antes = captured.descartes;
  await otra("3b6fb5c0-1122-4c33-8444-556677889900");
  await espera(() => captured.descartes === antes + 1, "if the email fails the access should be undone");
  buzon.rechaza = false;
  await otra("4b6fb5c0-1122-4c33-8444-556677889900");
  await espera(() => codigosPara("otra@example.com").length === 1, "the next request should send the code");
  assert(codigosPara("buyer@example.com").length === 1 && captured.accesos.size === 2, "only the two emails get access, one code each");

  assert(captured.leads.some((lead) => lead?.persona === "comprador" && lead?.listing?.id === listingId && String(lead?.note || "").includes("Motivo: documentacion")), "interest POST should send buyer lead to Lead Hub");
  // El área de comprador enseña las solicitudes de cualquiera de los dos contactos.
  assert(captured.leads.some((lead) => lead?.persona === "comprador" && lead?.phone === "600000000" && lead?.email === "buyer@example.com"), "interest POST should send both phone and email so the request shows up in the buyer area");
  assert(captured.crmContacts.some((contact) => contact?.listing_id === listingId && contact?.privacidad === true && contact?.privacy_version === "qa-privacy-v1" && contact?.external_event_id === "9b6fb5c0-1122-4c33-8444-556677889900" && contact?.motivo === "documentacion" && contact?.utm_source === "qa_campaign" && String(contact?.mensaje || "").includes("Privacidad: aceptada (qa-privacy-v1)")), "interest POST should create the structured commercial contact in CRM with privacy and attribution evidence");

  // Área privada: sin sesión no se ve, con un código equivocado no se entra.
  const anonArea = await get(baseUrl, "/comprador");
  assert([302, 303, 307].includes(anonArea.status) && (anonArea.headers.get("location") || "").includes("/comprador/acceso"), "buyer area without session should redirect to /comprador/acceso");
  const wrongCode = await postForm(baseUrl, "/api/buyer-auth", { contact: "buyer@example.com", code: "CB-MAL-0000", next: "/comprador" });
  assert(wrongCode.status === 302 && (wrongCode.headers.get("location") || "").includes("/comprador/acceso?error=1"), "a wrong buyer code should go back to access with error=1");
  assert(!cookieFrom(wrongCode, "v2_buyer_session"), "a wrong buyer code must not open a session");
  const accessError = await get(baseUrl, "/comprador/acceso?error=1");
  assert((await accessError.text()).includes("Contacto o código incorrecto"), "buyer access should explain a wrong code");

  const buyerAuth = await postForm(baseUrl, "/api/buyer-auth", {
    contact: "buyer@example.com",
    code: "CB-QA-2026",
    next: "/comprador",
  });
  assert(buyerAuth.status === 302, "buyer auth should redirect");
  const buyerCookie = cookieFrom(buyerAuth, "v2_buyer_session");
  assert(buyerCookie, "buyer auth should set buyer session cookie");
  assert((buyerAuth.headers.get("location") || "").includes("/comprador/tratamiento-datos"), "buyer auth should require consent first");
  const areaBeforeConsent = await get(baseUrl, "/comprador", buyerCookie);
  assert((areaBeforeConsent.headers.get("location") || "").includes("/comprador/tratamiento-datos"), "buyer area should stay closed until the buyer accepts data processing");

  const consentForm = {
    signer_name: "Buyer QA",
    signer_id_doc: "00000000T",
    signature_text: "Buyer QA",
    accepted_privacy: "1",
    accepted_operations: "1",
    accepted_rights: "1",
    next: "/comprador",
  };
  // Sin aceptar la privacidad no se guarda ningún consentimiento.
  const { accepted_privacy: _noPrivacy, ...consentWithoutPrivacy } = consentForm;
  await postForm(baseUrl, "/api/buyer-consent", consentWithoutPrivacy, buyerCookie);
  assert(!captured.consents.some((consent) => consent?.persona === "comprador"), "buyer consent without privacy must not be stored");
  // El marketing es opcional: se acepta el tratamiento sin marcarlo, y queda en «no».
  const buyerConsent = await postForm(baseUrl, "/api/buyer-consent", consentForm, buyerCookie);
  assert(buyerConsent.status === 302, "buyer consent should redirect");
  const storedConsent = captured.consents.find((consent) => consent?.persona === "comprador");
  assert(storedConsent, "buyer consent should be stored in the lead-hub");
  assert(storedConsent?.accepted_marketing === false, "marketing must stay optional and be stored as not accepted when unchecked");

  // Al volver a entrar ya no se pide otra vez el consentimiento.
  const secondLogin = await postForm(baseUrl, "/api/buyer-auth", { contact: "buyer@example.com", code: "CB-QA-2026", next: "/comprador" });
  assert((secondLogin.headers.get("location") || "").endsWith("/comprador"), "a returning buyer with consent should go straight to the area");

  const buyerArea = await get(baseUrl, "/comprador", buyerCookie);
  const buyerHtml = await buyerArea.text();
  assert(buyerArea.status === 200, "buyer area should return 200 with session");
  assert(buyerHtml.includes("Seguimiento privado de tu búsqueda"), "buyer area should render dashboard");
  assert(buyerHtml.includes("Piso QA verificado"), "buyer area should list the listing the buyer asked about");

  ctx.buyerCookie = buyerCookie;
}

async function recorridoPropietario(ctx) {
  const { baseUrl } = ctx;
  recorrido("Propietario: quiere vender y pide acceso a su portal del CRM");
  const { portalCookie } = ctx;

  // Quien quiere vender no tiene cuenta: «Publicar» no puede pedir la contraseña del portal.
  const publishAnon = await get(baseUrl, "/publicar");
  const publishHtml = await publishAnon.text();
  assert(publishAnon.status === 200, "/publicar must be public (no portal password)");
  assert(publishHtml.includes("Comprobaciones a la vista"), "/publicar should render product landing");

  const publishPrivacy = publishHtml.match(/name="privacy_version" value="([^"]+)"/)?.[1] || "";
  assert(publishPrivacy, "/publicar should send the privacy notice version with the form");
  assert(publishHtml.includes('href="/privacidad"'), "/publicar consent should link to the privacy policy");
  const publishForm = {
    privacy_version: publishPrivacy,
    nombre: "Owner QA",
    telefono: "600111222",
    email: "owner@example.com",
    ciudad: "Málaga",
    operacion: "venta",
    mensaje: "Quiero publicar mi inmueble",
    consent: "1",
  };
  const ownerLeadsBefore = captured.leads.filter((lead) => lead?.persona === "propietario").length;
  const { consent: _omit, ...publishWithoutConsent } = publishForm;
  const publishNoConsent = await postForm(baseUrl, "/api/publicar", publishWithoutConsent);
  assert((publishNoConsent.headers.get("location") || "").includes("error=missing_consent"), "publish without consent should go back with error=missing_consent");
  assert(captured.leads.filter((lead) => lead?.persona === "propietario").length === ownerLeadsBefore, "publish without consent must not create an owner lead");

  const publishOutdated = await postForm(baseUrl, "/api/publicar", { ...publishForm, privacy_version: "version-antigua" });
  assert((publishOutdated.headers.get("location") || "").includes("error=privacy_outdated"), "publish with an old privacy version should ask to review it again");
  assert(captured.leads.filter((lead) => lead?.persona === "propietario").length === ownerLeadsBefore, "publish with an old privacy version must not create an owner lead");

  const publishRes = await postForm(baseUrl, "/api/publicar", publishForm);
  assert(publishRes.status === 302, "publish POST should redirect");
  assert((publishRes.headers.get("location") || "").includes("sent=1"), "publish POST should redirect with sent=1");
  assert(captured.leads.some((lead) => lead?.persona === "propietario" && String(lead?.note || "").includes("Solicitud: Publicar inmueble")), "publish POST should create owner lead");
  assert(captured.leads.some((lead) => lead?.persona === "propietario" && lead?.privacy_version === publishPrivacy && String(lead?.note || "").includes(`Privacidad: aceptada (${publishPrivacy})`)), "publish POST should store which privacy notice version the owner accepted");

  // El chat recogía nombre, teléfono y email sin aviso de privacidad ni casilla.
  const chatLead = { persona: "propietario", intent: "contacto", name: "Chat QA", contact: "600333444", phone: "600333444", note: "Motivo: contacto", consent: true, privacy_version: publishPrivacy };
  const postChat = (cambio) => fetch(`${baseUrl}/api/leads`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...chatLead, ...cambio }) });
  const leadsDelChat = () => captured.leads.filter((lead) => lead?.contact === "600333444");
  for (const [cambio, status, error] of [
    [{ consent: undefined }, 400, "missing_consent"],
    [{ consent: "1" }, 400, "missing_consent"],
    [{ privacy_version: undefined }, 409, "privacy_outdated"],
    [{ privacy_version: "version-antigua" }, 409, "privacy_outdated"],
  ]) {
    const res = await postChat(cambio);
    assert(res.status === status && (await res.json()).error === error, `chat lead ${JSON.stringify(cambio)} should answer ${status} ${error}`);
  }
  assert(leadsDelChat().length === 0, "chat lead without valid consent must not reach the lead-hub");
  assert((await postChat({})).status === 200, "chat lead with consent should be accepted");
  assert(leadsDelChat().length === 1 && leadsDelChat()[0].privacy_version === publishPrivacy && leadsDelChat()[0].note.includes(`Privacidad: aceptada (${publishPrivacy})`), "chat lead should store which privacy notice version was accepted");

  // En el chat, el código de comprador tampoco vuelve al navegador.
  const compradorDelChat = await (await postChat({ persona: "comprador", contact: "chat@example.com", email: "chat@example.com" })).json();
  assert(compradorDelChat.acceso === "correo" && !JSON.stringify(compradorDelChat).includes("CB-QA-2026"), "chat should say the code goes by email without returning it");
  await espera(() => buzon.correos.map(legible).some((c) => c.includes("To: chat@example.com") && c.includes("CB-QA-2026")), "the chat buyer should get the code by email");

  // El portal del propietario es el del CRM: el antiguo de aquí queda apagado y sus
  // enlaces viejos acaban en la página que lo explica.
  const ownerAuth = await postForm(baseUrl, "/api/owner-auth", { code: "V2-QA-2026", next: "/owner" });
  assert(ownerAuth.status === 410, "retired owner auth should answer 410");
  const ownerArea = await get(baseUrl, "/owner");
  assert(ownerArea.status === 307, "retired owner area should redirect");
  assert((ownerArea.headers.get("location") || "").endsWith("/propietarios/acceso"), "owner area should redirect to owner access page");
  const ownerAccess = await get(baseUrl, "/propietarios/acceso");
  const ownerAccessHtml = await ownerAccess.text();
  assert(ownerAccess.status === 200, "owner access page should return 200");
  assert(ownerAccessHtml.includes("Tu portal de propietario lo abre tu agencia"), "owner access page should explain the CRM portal");

  const leadsBeforeOwner = captured.leads.length;
  const ownerPage = await get(baseUrl, `/interes?listing=${listingId}&tipo=contacto&motivo=acceso_propietario&next=/inmuebles/${listingId}`, portalCookie);
  const ownerPageHtml = await ownerPage.text();
  assert(ownerPageHtml.includes("Pide acceso a tu portal de propietario"), "owner request page should use owner copy");
  const ownerEventId = ownerPageHtml.match(/name="event_id" value="([^"]+)"/)?.[1] || "";
  const ownerPrivacy = ownerPageHtml.match(/name="privacy_version" value="([^"]+)"/)?.[1] || "";
  const ownerReq = await postForm(baseUrl, "/api/interes", {
    listing: listingId, tipo: "contacto", motivo: "acceso_propietario", nombre: "Owner QA",
    telefono: "600000000", consent: "1", privacy_version: ownerPrivacy, event_id: ownerEventId,
    next: `/inmuebles/${listingId}`,
  }, portalCookie);
  assert(ownerReq.status === 302, "owner request should redirect");
  const ownerLocation = ownerReq.headers.get("location") || "";
  assert(ownerLocation.includes("sent=1") && !ownerLocation.includes("buyer_code"), "owner request should succeed without buyer code");
  assert(captured.leads.length === leadsBeforeOwner, "owner request should not create a buyer lead");
  assert(captured.crmContacts.some((c) => c?.motivo === "acceso_propietario"), "owner request should reach the CRM inbox");
}

async function recorridoAgencia(ctx) {
  const { baseUrl } = ctx;
  recorrido("Agencia: entra al admin, revisa solicitudes y activa un servicio que el comprador ve");
  const { buyerCookie } = ctx;

  // Sin sesión de admin no se ve nada, y una contraseña equivocada no abre sesión.
  const anonAdmin = await get(baseUrl, "/admin/leads");
  assert(anonAdmin.status === 302 && (anonAdmin.headers.get("location") || "").includes("/admin/acceso"), "admin without session should redirect to /admin/acceso");
  const anonAdminApi = await postForm(baseUrl, "/api/admin/services/activate", { listing_id: listingId, service: "purchase_tracking" });
  assert(anonAdminApi.status === 302 && (anonAdminApi.headers.get("location") || "").includes("/admin/acceso"), "admin API without session must not run");
  const badAdmin = await postForm(baseUrl, "/api/admin-auth", { password: "no-es-esta", next: "/admin" });
  assert(!cookieFrom(badAdmin, "v2_admin_auth"), "a wrong admin password must not set the admin cookie");
  assert((badAdmin.headers.get("location") || "").includes("error=1"), "a wrong admin password should go back with error=1");

  const adminAuth = await postForm(baseUrl, "/api/admin-auth", {
    password: adminPassword,
    next: "/admin",
  });
  assert(adminAuth.status === 302, "admin auth should redirect");
  const adminCookie = cookieFrom(adminAuth, "v2_admin_auth");
  assert(adminCookie, "admin auth should set admin cookie");

  const adminHome = await get(baseUrl, "/admin", adminCookie);
  const adminHomeHtml = await adminHome.text();
  assert(adminHome.status === 200, "admin home should return 200");
  assert(!adminHomeHtml.includes("/admin/owners"), "admin home must not link to the retired owner admin");

  // La solicitud que dejó el comprador aparece en el admin.
  const adminLeads = await get(baseUrl, "/admin/leads", adminCookie);
  const adminLeadsHtml = await adminLeads.text();
  assert(adminLeads.status === 200, "admin leads should return 200");
  assert(adminLeadsHtml.includes("buyer@example.com") && adminLeadsHtml.includes("Piso QA verificado"), "admin leads should show the buyer's request and its listing");

  const adminBuyers = await get(baseUrl, "/admin/buyers", adminCookie);
  const adminBuyersHtml = await adminBuyers.text();
  assert(adminBuyers.status === 200, "admin buyers should return 200");
  assert(adminBuyersHtml.includes("Compradores existentes"), "admin buyers should list existing buyers");

  // El código que genera la agencia no va en la URL, donde quedaba en el historial.
  const codigoAgencia = await postForm(baseUrl, "/api/admin/buyers/create", { contact: "600777888" }, adminCookie);
  const destinoCodigo = codigoAgencia.headers.get("location") || "";
  assert(destinoCodigo.endsWith("/admin/buyers?created=1") && /v2_admin_buyer_code=[^;]+;.*httponly/i.test(codigoAgencia.headers.get("set-cookie") || ""), "the agency's code should travel in an httpOnly cookie, not in the URL");
  const conCodigo = await (await get(baseUrl, "/admin/buyers?created=1", `${adminCookie}; ${cookieFrom(codigoAgencia, "v2_admin_buyer_code")}`)).text();
  assert(conCodigo.includes("CB-AG-2026") && conCodigo.includes("600777888"), "admin should show the new code and whose it is");

  const activateService = await postForm(baseUrl, "/api/admin/services/activate", {
    return_to: "/admin/buyers",
    listing_id: listingId,
    subject_type: "buyer",
    subject_contact: "buyer@example.com",
    subject_id: "buyer-qa",
    service: "purchase_tracking",
    status: "active",
    note: "QA tracking",
  }, adminCookie);
  assert(activateService.status === 303, "service activation should redirect");
  assert(captured.operationServices.some((service) => service.listing_id === listingId && service.subject_contact === "buyer@example.com" && service.service === "purchase_tracking"), "service activation should persist operation service");

  const buyerAreaWithService = await get(baseUrl, "/comprador", buyerCookie);
  const buyerServiceHtml = await buyerAreaWithService.text();
  assert(buyerServiceHtml.includes("Seguimiento activo"), "buyer area should show operation tracking when admin enables it");

  const adminListing = await get(baseUrl, `/admin/listings/${listingId}`, adminCookie);
  const adminListingHtml = await adminListing.text();
  assert(adminListing.status === 200, "admin listing should return 200");
  assert(adminListingHtml.includes("Servicios de operación"), "admin listing should show operation services");
  assert(adminListingHtml.includes("Auditoría de servicios"), "admin listing should show service audit");

  const operationsPage = await get(baseUrl, "/admin/operations", adminCookie);
  const operationsHtml = await operationsPage.text();
  assert(operationsPage.status === 200, "admin operations should return 200");
  assert(operationsHtml.includes("Operaciones y servicios"), "admin operations should render title");
  assert(operationsHtml.includes("Seguimiento de compraventa"), "admin operations should list active tracking");
  assert(operationsHtml.includes("Archivo QA"), "admin operations should expose QA archive tool");

  const qaArchive = await postForm(baseUrl, "/api/admin/qa/archive", {
    return_to: "/admin/operations",
    confirm: "ARCHIVE_QA",
  }, adminCookie);
  assert(qaArchive.status === 303, "QA archive should redirect");
  assert((qaArchive.headers.get("location") || "").includes("qa_archived=1"), "QA archive should report success");
}

const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");

// `next start` necesita un build previo, y el build exige CRM_PORTAL_ORIGIN. Lo hacemos
// aquí para que `npm run test:qa` funcione solo. QA_SKIP_BUILD=1 reutiliza el build que
// ya exista (lo usa la CI, que compila en un paso aparte).
async function ensureBuild() {
  const hasBuild = existsSync(path.join(process.cwd(), ".next", "BUILD_ID"));
  if (process.env.QA_SKIP_BUILD === "1") {
    assert(hasBuild, "QA_SKIP_BUILD=1 pero no hay build: ejecuta antes `npm run build`");
    return;
  }
  console.log("Compilando el portal para la prueba…");
  const build = spawn(process.execPath, [nextBin, "build", "--webpack"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      CRM_PORTAL_ORIGIN: process.env.CRM_PORTAL_ORIGIN || "http://127.0.0.1:9",
    },
    stdio: "inherit",
  });
  const [code] = await once(build, "exit");
  assert(code === 0, `npm run build falló con código ${code}`);
}

async function main() {
  await ensureBuild();
  const mockServer = createMockServer();
  mockServer.listen(0, "127.0.0.1");
  await once(mockServer, "listening");
  const mockPort = mockServer.address().port;
  const mockOrigin = `http://127.0.0.1:${mockPort}`;
  const correo = servidorDeCorreo();
  correo.listen(0, "127.0.0.1");
  await once(correo, "listening");
  const puertoDeCorreo = correo.address().port;
  const appPort = await freePort();
  const baseUrl = `http://127.0.0.1:${appPort}`;

  // Se lanza Next directamente y en su propio grupo de procesos: con `npm run start`,
  // matar a npm dejaba vivo el servidor de Next y la prueba no terminaba nunca.
  const child = spawn(process.execPath, [nextBin, "start", "--hostname", "127.0.0.1", "--port", String(appPort)], {
    cwd: process.cwd(),
    detached: true,
    env: {
      ...process.env,
      NODE_ENV: "development",
      NEXT_PUBLIC_SITE_URL: baseUrl,
      CRM_ORIGIN: mockOrigin,
      CRM_PORTAL_ORIGIN: mockOrigin,
      FOTOS_CONSULTA_MS: "300",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(puertoDeCorreo),
      SMTP_USER: "",
      AVISOS_FROM: "Verifika2 <avisos@example.test>",
      AVISOS_WEB: baseUrl,
      AVISOS_CADA_MS: "400",
      AVISOS_ESPERA_HORAS: "0",
      AVISOS_HORARIO: "0-24",
      LEAD_HUB_URL: mockOrigin,
      LEAD_HUB_TOKEN: hubToken,
      LEADS_WEBHOOK_URL: mockOrigin,
      LEADS_WEBHOOK_TOKEN: hubToken,
      PORTAL_PASSWORD: portalPassword,
      PORTAL_AUTH_SECRET: sessionSecret,
      ADMIN_PASSWORD: adminPassword,
      ADMIN_AUTH_SECRET: sessionSecret,
      OWNER_SESSION_SECRET: sessionSecret,
      BUYER_SESSION_SECRET: sessionSecret,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    output += chunk.toString();
  });

  try {
    await waitFor(`${baseUrl}/healthz`);
    const ctx = { baseUrl };
    await recorridoPublico(ctx);
    await recorridoFotos(ctx);
    await recorridoAvisos(ctx);
    await recorridoVideo(ctx);
    await recorridoCargas(ctx);
    await recorridoComprador(ctx);
    await recorridoPropietario(ctx);
    await recorridoAgencia(ctx);
    console.log(`QA smoke passed: ${checks} comprobaciones contra el CRM y el lead-hub simulados`);
  } finally {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {}
    correo.close();
    mockServer.closeAllConnections();
    mockServer.close();
    await Promise.race([once(child, "exit"), delay(5000)]);
    await Promise.race([once(mockServer, "close"), delay(1000)]).catch(() => {});
    if (child.exitCode && child.exitCode !== 0 && !output.includes("Ready")) {
      console.error(output);
    }
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
