import { NextResponse } from "next/server";
import { leadHubFetch } from "@/lib/leadHub";

// Cuenta una visita a una página pública. Sin cookies y sin guardar nada de la persona:
// solo la ruta y de dónde viene. Si el contador falla, la web sigue igual.
export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  try {
    const res = await leadHubFetch("/v1/events/page", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        path: text(body.path, 300),
        utm_source: text(body.utm_source, 60),
        referrer_host: text(body.referrer_host, 120),
        site_host: new URL(request.url).host,
      }),
    });
    return NextResponse.json({ ok: res.ok }, { status: res.ok ? 200 : 502 });
  } catch {
    return NextResponse.json({ ok: false, error: "hub_not_configured" }, { status: 500 });
  }
}
