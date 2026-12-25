import { NextResponse } from "next/server";
import { leadHubFetch } from "@/lib/leadHub";
import { publicOrigin, sanitizeRelativePath } from "@/lib/http";
import { PRIVACIDAD_VERSION } from "@/lib/legal";
import { fetchPortalContactNotice, fetchPortalListing } from "@/lib/crmPortal";

function normalize(value: unknown) {
  return String(value ?? "").trim();
}

function pickIntent(tipo: string) {
  const t = normalize(tipo).toLowerCase();
  if (t === "visita") return "visita";
  if (t === "contacto") return "contacto";
  return "info";
}

function buildNote(parts: Array<string | null | undefined>) {
  const clean = (parts || [])
    .map((p) => normalize(p))
    .filter(Boolean);
  return clean.length ? clean.join("\n") : undefined;
}

function paidServiceLabel(motivo: string) {
  if (motivo === "dossier_basico") return "Servicio interno solicitado: verificación documental básica";
  if (motivo === "dossier_completo") return "Servicio interno solicitado: dossier documental completo";
  return "";
}

export async function POST(request: Request) {
  const origin = publicOrigin(request);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_form" }, { status: 400 });
  }

  const listingId = normalize(form.get("listing"));
  const tipo = normalize(form.get("tipo")) || "info";
  const intent = pickIntent(tipo);

  const name = normalize(form.get("nombre")) || undefined;
  const email = normalize(form.get("email")) || "";
  const phone = normalize(form.get("telefono")) || "";
  const message = normalize(form.get("mensaje")) || "";
  const motivo = normalize(form.get("motivo")) || intent;
  const urgencia = normalize(form.get("urgencia"));
  const horario = normalize(form.get("horario"));
  const consent = normalize(form.get("consent"));
  const privacyVersion = normalize(form.get("privacy_version"));
  const eventId = normalize(form.get("event_id"));

  const contact = email || phone;
  const next = sanitizeRelativePath(form.get("next"), "/inmuebles");

  if (!contact) {
    const url = new URL("/interes", origin);
    if (listingId) url.searchParams.set("listing", listingId);
    url.searchParams.set("tipo", tipo);
    url.searchParams.set("error", "missing_contact");
    return NextResponse.redirect(url, 302);
  }

  if ((intent === "visita" || motivo === "visita") && !phone) {
    const url = new URL("/interes", origin);
    if (listingId) url.searchParams.set("listing", listingId);
    url.searchParams.set("tipo", tipo);
    url.searchParams.set("error", "missing_phone");
    return NextResponse.redirect(url, 302);
  }

  if (consent !== "1") {
    const url = new URL("/interes", origin);
    if (listingId) url.searchParams.set("listing", listingId);
    url.searchParams.set("tipo", tipo);
    url.searchParams.set("error", "missing_consent");
    return NextResponse.redirect(url, 302);
  }

  let listing: Awaited<ReturnType<typeof fetchPortalListing>> | null = null;
  let privacyNotice: Awaited<ReturnType<typeof fetchPortalContactNotice>> | null = null;
  try {
    if (listingId) {
      [listing, privacyNotice] = await Promise.all([
        fetchPortalListing(listingId),
        fetchPortalContactNotice(listingId),
      ]);
    }
  } catch {
    listing = null;
    privacyNotice = null;
  }
  if (!listingId || !privacyNotice || privacyVersion !== privacyNotice.version || !/^[0-9a-f-]{36}$/i.test(eventId)) {
    const url = new URL("/interes", origin);
    if (listingId) url.searchParams.set("listing", listingId);
    url.searchParams.set("tipo", tipo);
    url.searchParams.set("error", "privacy_unavailable");
    return NextResponse.redirect(url, 302);
  }
  const note = buildNote([
    `Privacidad: aceptada (${privacyNotice.version})`,
    `Privacidad de Verifika2: informada (${PRIVACIDAD_VERSION})`,
    paidServiceLabel(motivo),
    motivo ? `Motivo: ${motivo === "acceso_propietario" ? "el propietario pide acceso a su portal" : motivo}` : null,
    urgencia ? `Prioridad: ${urgencia}` : null,
    horario ? `Horario preferido: ${horario}` : null,
    phone ? `Teléfono: ${phone}` : null,
    email ? `Email: ${email}` : null,
    message ? `Mensaje: ${message}` : null,
  ]);

  const crmPayload = {
    listing_id: listingId,
    external_event_id: eventId,
    nombre: name || "Interesado",
    telefono: phone,
    email,
    mensaje: note || "",
    privacidad: true,
    privacy_version: privacyVersion,
    intent,
    motivo,
    urgencia,
    horario_preferido: horario,
    source_path: new URL(request.url).pathname,
    source_href: request.headers.get("referer") ?? "",
    // El CRM limita contactos por IP; como entrega el lead-hub, le pasamos la de quien escribe.
    client_ip: clientIp(request),
    ...Object.fromEntries(
      ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]
        .map((key) => [key, normalize(form.get(key))])
        .filter(([, value]) => Boolean(value)),
    ),
  };
  try {
    const durable = await leadHubFetch("/v1/crm-contacts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(crmPayload),
    });
    if (!durable.ok) throw new Error("contact_not_persisted");
  } catch {
    const url = new URL("/interes", origin);
    url.searchParams.set("listing", listingId);
    url.searchParams.set("tipo", tipo);
    url.searchParams.set("error", "crm_failed");
    return NextResponse.redirect(url, 302);
  }

  // El propietario que pide acceso a su portal no es un comprador: ni lead de compra
  // ni código de área comprador. Ya está en la bandeja del CRM, que es lo que importa.
  if (motivo === "acceso_propietario") {
    return NextResponse.redirect(okUrlForCrm(origin, listingId, tipo, motivo, next), 302);
  }

  const payload = {
    persona: "comprador",
    intent,
    name,
    contact,
    // El área comprador se abre con el teléfono o con el email, como dice la pantalla:
    // el hub da de alta los dos solo si le llegan los dos, no solo `contact`.
    email,
    phone,
    note,
    listing: listing
      ? {
          id: listing.id,
          title: listing.title,
          city: listing.city,
          operation: listing.operation,
          verifiedAt: listing.verifiedAt,
          certified: listing.certified,
        }
      : listingId
          ? { id: listingId }
          : undefined,
    source: {
      path: new URL(request.url).pathname,
      href: request.headers.get("referer") ?? "",
    },
    external_event_id: eventId,
  };

  let buyerCode = "";
  try {
    const res = await leadHubFetch("/v1/leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return NextResponse.redirect(okUrlForCrm(origin, listingId, tipo, motivo, next), 302);
    }
    const data = await res.json().catch(() => null);
    buyerCode = normalize(data?.buyer_code);
  } catch {
    return NextResponse.redirect(okUrlForCrm(origin, listingId, tipo, motivo, next), 302);
  }

  const okUrl = new URL("/interes", origin);
  if (listingId) okUrl.searchParams.set("listing", listingId);
  okUrl.searchParams.set("tipo", tipo);
  okUrl.searchParams.set("motivo", motivo);
  okUrl.searchParams.set("sent", "1");
  okUrl.searchParams.set("next", next);
  const response = NextResponse.redirect(okUrl, 302);
  // El código de acceso del comprador iba en la URL: quedaba en el historial, en los
  // registros del servidor y en cualquier enlace que se reenviara. Va en una cookie
  // que sólo lee el servidor, para esta página y durante cinco minutos.
  if (buyerCode) {
    response.cookies.set(BUYER_CODE_FLASH_COOKIE, buyerCode, {
      httpOnly: true,
      sameSite: "lax",
      secure: okUrl.protocol === "https:",
      path: "/interes",
      maxAge: 300,
    });
  }
  return response;
}

const BUYER_CODE_FLASH_COOKIE = "v2_buyer_code_flash";

function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for") || "";
  return (forwarded.split(",")[0] || request.headers.get("x-real-ip") || "").trim().slice(0, 64);
}

function okUrlForCrm(origin: string, listingId: string, tipo: string, motivo: string, next: string) {
  const url = new URL("/interes", origin);
  url.searchParams.set("listing", listingId);
  url.searchParams.set("tipo", tipo);
  url.searchParams.set("motivo", motivo);
  url.searchParams.set("sent", "1");
  url.searchParams.set("next", next);
  return url;
}
