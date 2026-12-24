import { propertyTypeLabel, type Listing } from "@/lib/listings";
import { leeVideo, type Video } from "@/lib/portal/video";

const DEFAULT_ORIGIN = "https://crm.verifika2.com";

function normalize(value: unknown) {
  return String(value ?? "").trim();
}

function normalizeOperation(value: unknown): Listing["operation"] {
  const raw = normalize(value).toLowerCase();
  if (["alquiler", "arrendamiento", "renta"].includes(raw)) return "alquiler";
  return "venta";
}

function normalizePropertyType(value: unknown): Listing["propertyType"] {
  const raw = normalize(value).toLowerCase();
  if (raw.includes("ático") || raw.includes("atico")) return "ático";
  if (raw.includes("garaje") || raw.includes("parking") || raw.includes("aparcamiento") || raw.includes("plaza de")) return "garaje";
  if (raw.includes("trastero")) return "trastero";
  if (raw.includes("terreno") || raw.includes("solar") || raw.includes("parcela") || raw.includes("finca rústica")) return "terreno";
  if (raw.includes("oficina") || raw.includes("despacho")) return "oficina";
  if (raw.includes("nave") || raw.includes("almacén") || raw.includes("almacen")) return "nave";
  if (raw.includes("edificio")) return "edificio";
  if (raw.includes("casa") || raw.includes("chalet") || raw.includes("villa") || raw.includes("adosado") || raw.includes("pareado")) return "casa";
  if (raw.includes("local")) return "local";
  return "piso";
}

// Lee importes en los dos formatos: «245000.00» (el del CRM) y «245.000,00».
// Antes se quitaban todos los puntos y «245000.00» se leía como 24.500.000.
export function numberValue(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  let raw = normalize(value).replace(/[^\d.,-]/g, "");
  if (!raw) return 0;
  const lastComma = raw.lastIndexOf(",");
  const lastDot = raw.lastIndexOf(".");
  if (lastComma > lastDot) {
    raw = raw.replace(/\./g, "").replace(",", ".");
  } else if (lastDot > -1 && (raw.match(/\./g) || []).length === 1 && raw.length - lastDot - 1 <= 2) {
    raw = raw.replace(/,/g, "");
  } else {
    raw = raw.replace(/[.,]/g, "");
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

// Vacío es «sin dato», no cero: Number("") da 0 y el mapa se iba al punto 0,0.
export function optionalNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const raw = normalize(value).replace(",", ".");
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatPrice(value: unknown, operation: Listing["operation"]) {
  const amount = numberValue(value);
  if (amount <= 0) return "Consultar";
  const formatted = new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(amount);
  return operation === "alquiler" ? `${formatted}/mes` : formatted;
}

function firstText(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = normalize(source[key]);
    if (value) return value;
  }
  return "";
}

function absoluteCrmUrl(value: unknown) {
  const raw = normalize(value);
  if (!raw) return "";
  try {
    return new URL(raw).toString();
  } catch {
    return new URL(raw.startsWith("/") ? raw : `/${raw}`, crmOrigin()).toString();
  }
}

// Habitaciones y baños sólo donde tienen sentido: un garaje con «5 habitaciones» es
// un dato mal metido en la ficha, y el portal no debe enseñarlo.
const TIPOS_CON_HABITACIONES: ReadonlyArray<Listing["propertyType"]> = ["piso", "casa", "ático"];
const TIPOS_CON_BANOS: ReadonlyArray<Listing["propertyType"]> = ["piso", "casa", "ático", "oficina", "local"];

function buildDetails(source: Record<string, unknown>, propertyType: Listing["propertyType"]) {
  const details: string[] = [];
  const m2 = numberValue(source.m2);
  const rooms = numberValue(source.habitaciones);
  const baths = numberValue(source.banos);
  const zone = firstText(source, ["zona"]);
  const subtype = firstText(source, ["subtipologia"]);

  if (rooms > 0 && TIPOS_CON_HABITACIONES.includes(propertyType)) details.push(`${rooms} ${rooms === 1 ? "habitación" : "habitaciones"}`);
  if (baths > 0 && TIPOS_CON_BANOS.includes(propertyType)) details.push(`${baths} ${baths === 1 ? "baño" : "baños"}`);
  // «73.9 m²» con punto y «3 habitaciones · … · 3 dormitorios»: la subtipología del
  // CRM repite el número de habitaciones. Se escribe el decimal en español y la
  // subtipología solo cuando dice algo que no esté ya.
  if (m2 > 0) details.push(`${m2.toLocaleString("es-ES", { maximumFractionDigits: 1 })} m²`);
  const repiteHabitaciones = rooms > 0 && /^\s*\d+\s*(dormitorios?|habitaci[oó]n(es)?|hab\.?)\s*$/i.test(subtype);
  if (subtype && !repiteHabitaciones) details.push(subtype);
  if (zone) details.push(zone);

  return details;
}

function buildCommercialDescription(source: Record<string, unknown>, fallback: string, operation: Listing["operation"], propertyType: Listing["propertyType"]) {
  if (fallback) return fallback;
  const city = firstText(source, ["poblacion", "localidad", "ciudad", "provincia", "zona"]);
  const zone = firstText(source, ["zona"]);
  const location = [zone, city].filter(Boolean).join(", ") || "la zona";
  const details = buildDetails(source, propertyType);
  const op = operation === "alquiler" ? "alquiler" : "venta";
  if (propertyType === "local") {
    return `Local comercial en ${location}, disponible en ${op}. Publicación revisada con información clara para valorar ubicación, superficie y condiciones antes de concertar visita.`;
  }
  if (!["piso", "casa", "ático"].includes(propertyType)) {
    return `${propertyTypeLabel(propertyType)} en ${location}, disponible en ${op}. Revisa sus características y solicita visita para confirmar condiciones, disponibilidad y documentación.`;
  }
  if (operation === "alquiler") {
    return `Vivienda en ${location}, disponible en alquiler. Revisa sus características principales y solicita visita para confirmar condiciones, disponibilidad y documentación.`;
  }
  return `Inmueble en ${location}, disponible en venta. Ficha revisada para consultar precio, características y estado antes de avanzar con la operación. ${details.length ? `Destaca por: ${details.slice(0, 3).join(", ")}.` : ""}`;
}

function parsePhotos(source: Record<string, unknown>) {
  const candidates = [
    source.fotos,
    source.photos,
    source.galeria,
    source.gallery,
    source.foto,
    source.photo,
  ];
  const out: string[] = [];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      for (const item of candidate) {
        const url = typeof item === "object" && item ? (item as Record<string, unknown>).url : item;
        const absolute = absoluteCrmUrl(url);
        if (absolute && !out.includes(absolute)) out.push(absolute);
      }
    } else {
      const raw = normalize(candidate);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const url = typeof item === "object" && item ? (item as Record<string, unknown>).url : item;
            const absolute = absoluteCrmUrl(url);
            if (absolute && !out.includes(absolute)) out.push(absolute);
          }
          continue;
        }
      } catch {
        // Not JSON: handle as a single URL.
      }
      const absolute = absoluteCrmUrl(raw);
      if (absolute && !out.includes(absolute)) out.push(absolute);
    }
  }
  return out.slice(0, 12);
}

function mapCrmListing(raw: unknown): Listing | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const id = normalize(source.id);
  if (!id) return null;

  const operation = normalizeOperation(source.tipo_operacion ?? source.operation);
  const propertyType = normalizePropertyType(source.tipo_inmueble ?? source.propertyType);
  const city = firstText(source, ["poblacion", "localidad", "ciudad", "city", "provincia", "zona"]);
  const zone = firstText(source, ["zona"]);
  const province = firstText(source, ["provincia"]);
  const details = buildDetails(source, propertyType);
  const price = source.precio ?? source.priceValue ?? source.precio_encargo ?? source.precio_objetivo;
  const title =
    firstText(source, ["titulo_anuncio", "titulo", "title", "direccion", "referencia"]) ||
    "Inmueble Verifika2";
  const crmDescription = firstText(source, ["descripcion_larga", "descripcion_corta", "descripcion", "description"]);
  const description = buildCommercialDescription(source, crmDescription, operation, propertyType);
  const photos = parsePhotos(source);
  const lat = optionalNumber(source.lat);
  const agencyName = firstText(source, ["empresa_nombre", "inmobiliaria_nombre", "agencyName"]);
  const lon = optionalNumber(source.lon);

  return {
    id,
    title,
    city: city || "Ubicación disponible bajo solicitud",
    operation,
    propertyType,
    priceLabel: firstText(source, ["priceLabel"]) || formatPrice(price, operation),
    priceValue: numberValue(price),
    detailsShort: details.length ? details.slice(0, 4).join(" · ") : "Información disponible bajo solicitud",
    details: details.length ? details : ["Inmueble publicado", operation === "alquiler" ? "Alquiler" : "Venta"],
    description,
    // Antes, sin fecha, ponía «Verificado» en su lugar: un sello sin nada detrás.
    publishedAt: firstText(source, ["publicado_at", "publishedAt"]),
    verifiedAt: formatPublishedAt(firstText(source, ["publicado_at", "verifiedAt"])),
    certified: Boolean(Number(source.certificado ?? source.certified ?? 0)),
    published: source.publicado_at ? true : source.published !== false,
    photo: photos[0] || null,
    photos,
    rooms: TIPOS_CON_HABITACIONES.includes(propertyType) ? numberValue(source.habitaciones) : 0,
    baths: TIPOS_CON_BANOS.includes(propertyType) ? numberValue(source.banos) : 0,
    m2: numberValue(source.m2),
    features: parseFeatures(source.caracteristicas),
    videos: [leeVideo("Vídeo", source.video_url), leeVideo("Visita virtual", source.tour_virtual_url)].filter((v): v is Video => Boolean(v)),
    priceDrop: parsePriceDrop(source.bajada_precio, numberValue(price)),
    // La agencia de cada anuncio, la que manda el CRM. Fija a «Grupo Modernia», el
    // piso de otra agencia saldría con la marca de una ajena.
    agencyName: agencyName || "Grupo Modernia",
    agencyLogo: agencyLogo(source, agencyName),
    chatSiteKey: normalize(source.chat_site_key) || null,
    address: firstText(source, ["direccion", "address"]),
    zone,
    province,
    lat,
    lon,
    seoSlug: firstText(source, ["seo_slug", "slug"]) || id,
    // Sólo lo que consta en la ficha del CRM. Eran cuatro comprobaciones fijas, en
    // verde para todos los anuncios, hubiera o no papel detrás.
    verificationChecks: parseChecks(source.comprobaciones),
  };
}

function parseFeatures(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => normalize(item && typeof item === "object" ? (item as Record<string, unknown>).etiqueta : item))
    .filter(Boolean);
}

// Solo es una bajada si el precio publicado hoy es de verdad el rebajado: el CRM mira
// varias columnas de precio y una bajada vieja puede no corresponder al precio actual.
function parsePriceDrop(raw: unknown, current: number): Listing["priceDrop"] {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const from = numberValue(source.desde);
  const to = numberValue(source.hasta);
  return from > to && to > 0 && Math.abs(to - current) < 1 ? { from, to } : null;
}

function parseChecks(raw: unknown): NonNullable<Listing["verificationChecks"]> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const row = (item || {}) as Record<string, unknown>;
      const label = normalize(row.label);
      if (!label) return null;
      const status = normalize(row.status);
      return {
        key: normalize(row.clave),
        label,
        status: status === "ok" ? ("ok" as const) : status === "aviso" ? ("warning" as const) : ("review" as const),
        detail: normalize(row.detalle),
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
}

function formatPublishedAt(raw: string) {
  if (!raw) return "";
  const date = new Date(raw.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
}

function agencyLogo(source: Record<string, unknown>, agencyName: string) {
  const raw = firstText(source, ["empresa_logo", "inmobiliaria_logo"]);
  if (/^https?:\/\//.test(raw)) return raw;
  if (raw.startsWith("/")) return `${crmOrigin()}${raw}`;
  return agencyName && agencyName !== "Grupo Modernia" ? null : "/brand/grupo_modernia_logo.png";
}

// Para enlazar al CRM desde las páginas de administración del portal.
export function crmPublicOrigin() {
  return crmOrigin();
}

/** Clave del asistente de la casa, para las páginas que no son de un anuncio. */
export function houseChatSiteKey() {
  return normalize(process.env.PORTAL_CHAT_SITE_KEY) || null;
}

// Sin CRM_PORTAL_ORIGIN sólo se cae en el CRM de producción cuando esto corre en Render
// (que pone RENDER=true). Fuera de allí, un arranque en local o de pruebas mal configurado
// leía producción y, a través de lead-hub, podía escribir en ella.
export function crmOrigin() {
  const raw = normalize(process.env.CRM_PORTAL_ORIGIN || process.env.CRM_ORIGIN);
  const enRender = normalize(process.env.RENDER).toLowerCase() === "true";
  if (!raw) {
    if (enRender) return DEFAULT_ORIGIN;
    throw new Error("Falta CRM_PORTAL_ORIGIN: fuera de producción hay que decir a qué CRM apunta el portal.");
  }
  try {
    return new URL(raw).origin;
  } catch {
    if (enRender) return DEFAULT_ORIGIN;
    throw new Error(`CRM_PORTAL_ORIGIN no es una dirección válida: ${raw}`);
  }
}

export async function fetchPortalListings(options?: {
  q?: string;
  operacion?: "venta" | "alquiler" | "";
  ciudad?: string;
  certificado?: boolean;
  limit?: number;
  /** Trae todas las fotos de cada anuncio, no solo la portada. */
  galeria?: boolean;
}): Promise<Listing[]> {
  const origin = crmOrigin();
  const url = new URL("/api/portal_inmuebles", origin);
  if (options?.q) url.searchParams.set("q", options.q);
  if (options?.operacion) url.searchParams.set("operacion", options.operacion);
  if (options?.ciudad) url.searchParams.set("ciudad", options.ciudad);
  if (options?.certificado) url.searchParams.set("certificado", "1");
  if (options?.galeria) url.searchParams.set("galeria", "1");
  if (options?.limit) url.searchParams.set("limit", String(options.limit));

  // La galería cuesta al CRM una consulta por anuncio y la piden casi todas las páginas:
  // se comparte un minuto entre visitas. Los fallos no se guardan.
  if (options?.galeria) {
    const clave = url.toString();
    const previa = galerias.get(clave);
    if (previa && previa.hasta > Date.now()) return previa.anuncios;
    const anuncios = leeListado(url);
    galerias.set(clave, { hasta: Date.now() + 60_000, anuncios });
    const olvida = () => { if (galerias.get(clave)?.anuncios === anuncios) galerias.delete(clave); };
    anuncios.then((lista) => { if (!lista.length) olvida(); }, olvida);
    return anuncios;
  }
  return leeListado(url);
}

// Las páginas piden solo un par de combinaciones fijas: el mapa no crece con las visitas.
const galerias = new Map<string, { hasta: number; anuncios: Promise<Listing[]> }>();

async function leeListado(url: URL): Promise<Listing[]> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) return [];
  const data = (await res.json()) as unknown;
  if (!data || typeof data !== "object") return [];
  const listings = (data as Record<string, unknown>).listings;
  const rows = Array.isArray(listings)
    ? listings
    : Array.isArray((data as Record<string, unknown>).rows)
      ? ((data as Record<string, unknown>).rows as unknown[])
      : [];
  return rows.map(mapCrmListing).filter((listing): listing is Listing => Boolean(listing));
}

export async function fetchPortalListing(id: string): Promise<Listing | null> {
  const origin = crmOrigin();
  const url = new URL("/api/portal_inmueble", origin);
  url.searchParams.set("id", id);
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) return null;
  const data = (await res.json()) as unknown;
  if (!data || typeof data !== "object") return null;
  const listing = (data as Record<string, unknown>).listing;
  const row = listing || (data as Record<string, unknown>).row;
  return mapCrmListing(row);
}

export type PortalContactNotice = {
  version: string;
  paragraphs: string[];
};

export async function fetchPortalContactNotice(id: string): Promise<PortalContactNotice | null> {
  const url = new URL("/api/portal_contacto_aviso", crmOrigin());
  url.searchParams.set("id", id);
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) return null;
  const data = (await res.json()) as Record<string, unknown>;
  const version = normalize(data.version);
  const paragraphs = Array.isArray(data.parrafos)
    ? data.parrafos.map(normalize).filter(Boolean)
    : [];
  return version && paragraphs.length ? { version, paragraphs } : null;
}

export async function createPortalContact(payload: {
  listingId: string;
  eventId: string;
  name?: string;
  phone?: string;
  email?: string;
  message?: string;
  intent?: string;
  reason?: string;
  urgency?: string;
  preferredTime?: string;
  privacyVersion?: string;
  sourcePath?: string;
  sourceHref?: string;
  utm?: Record<string, string>;
}) {
  const res = await fetch(new URL("/api/portal_contacto", crmOrigin()), {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      listing_id: payload.listingId,
      external_event_id: payload.eventId,
      nombre: payload.name || "Interesado",
      telefono: payload.phone || "",
      email: payload.email || "",
      mensaje: payload.message || "",
      privacidad: true,
      privacy_version: payload.privacyVersion || "",
      intent: payload.intent || "",
      motivo: payload.reason || "",
      urgencia: payload.urgency || "",
      horario_preferido: payload.preferredTime || "",
      source_path: payload.sourcePath || "",
      source_href: payload.sourceHref || "",
      ...(payload.utm || {}),
    }),
  });
  if (res.ok) return;
  const body = await res.text().catch(() => "");
  throw new Error(`crm_contact_failed:${res.status}:${body.slice(0, 160)}`);
}
