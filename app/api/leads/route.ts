import { NextResponse } from "next/server";
import { daAccesoDeComprador } from "@/lib/accesoComprador";
import { leadHubFetch } from "@/lib/leadHub";
import { PRIVACIDAD_VERSION } from "@/lib/legal";

type LeadIntent = "info" | "visita" | "oferta" | "contacto";
type Persona = "comprador" | "propietario";

type LeadPayload = {
  persona: Persona;
  intent: LeadIntent;
  name?: string;
  contact: string;
  phone?: string;
  email?: string;
  note?: string;
  privacy_version: string;
  listing?: {
    id: string;
    title?: string;
    city?: string;
    operation?: "venta" | "alquiler";
    verifiedAt?: string;
    certified?: boolean;
  };
  source?: {
    path?: string;
    href?: string;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalize(value: unknown) {
  return String(value ?? "").trim();
}

function pickIntent(value: unknown): LeadIntent {
  const v = normalize(value);
  if (v === "visita") return "visita";
  if (v === "oferta") return "oferta";
  if (v === "contacto") return "contacto";
  return "info";
}

function pickPersona(value: unknown): Persona {
  const v = normalize(value);
  return v === "propietario" ? "propietario" : "comprador";
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  if (!isRecord(raw)) {
    return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400 });
  }

  const payload = raw as Record<string, unknown>;
  const contact = normalize(payload.contact);
  if (!contact) {
    return NextResponse.json({ ok: false, error: "missing_contact" }, { status: 400 });
  }

  // Se comprueba también aquí: la casilla del chat no impide llamar a esta ruta sin ella.
  // Se guarda qué versión del aviso aceptó (regla 4 de CLAUDE.md).
  if (payload.consent !== true) {
    return NextResponse.json({ ok: false, error: "missing_consent" }, { status: 400 });
  }
  if (payload.privacy_version !== PRIVACIDAD_VERSION) {
    return NextResponse.json({ ok: false, error: "privacy_outdated" }, { status: 409 });
  }

  const lead: LeadPayload = {
    persona: pickPersona(payload.persona),
    intent: pickIntent(payload.intent),
    name: normalize(payload.name) || undefined,
    contact,
    phone: normalize(payload.phone) || undefined,
    email: normalize(payload.email) || undefined,
    note: [normalize(payload.note), `Privacidad: aceptada (${PRIVACIDAD_VERSION})`].filter(Boolean).join("\n"),
    privacy_version: PRIVACIDAD_VERSION,
  };

  if (isRecord(payload.listing)) {
    const l = payload.listing;
    const id = normalize(l.id);
    if (id) {
      lead.listing = {
        id,
        title: normalize(l.title) || undefined,
        city: normalize(l.city) || undefined,
        operation: l.operation === "alquiler" ? "alquiler" : l.operation === "venta" ? "venta" : undefined,
        verifiedAt: normalize(l.verifiedAt) || undefined,
        certified: Boolean(l.certified),
      };
    }
  }

  if (isRecord(payload.source)) {
    lead.source = {
      path: normalize(payload.source.path) || undefined,
      href: normalize(payload.source.href) || undefined,
    };
  }

  const envelope = {
    ...lead,
    createdAt: new Date().toISOString(),
  };

  try {
    const res = await leadHubFetch("/v1/leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(envelope),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return NextResponse.json(
        { ok: false, error: "lead_hub_failed", detail: body.slice(0, 160) },
        { status: 502 },
      );
    }
  } catch (error) {
    // Antes se volcaba aquí la solicitud entera (nombre, teléfono, email, IP) y se
    // contestaba «ok»: el interesado creía haberla enviado y sólo quedaba en el log.
    // Ahora se dice que no se ha podido y en el log no va ningún dato personal.
    console.error("[verifika2-web] lead-hub no responde", {
      persona: lead.persona,
      intent: lead.intent,
      listing: lead.listing?.id ?? null,
      motivo: error instanceof Error ? error.message : "desconocido",
    });
    return NextResponse.json({ ok: false, error: "lead_hub_unavailable" }, { status: 503 });
  }

  // Como en /interes: el código va al correo, nunca al navegador.
  const acceso = lead.persona === "comprador" && daAccesoDeComprador(request, { email: lead.email || lead.contact, name: lead.name });
  return NextResponse.json({ ok: true, acceso: acceso ? "correo" : undefined });
}
