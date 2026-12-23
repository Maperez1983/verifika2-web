import { NextResponse } from "next/server";
import { alHub } from "@/lib/avisos/envio";
import { publicOrigin } from "@/lib/http";

/**
 * Baja. Llega de dos sitios: el botón «Cancelar suscripción» del propio programa de correo
 * (RFC 8058, con el enlace en la dirección) y los botones de /avisos.
 */
export async function POST(request: Request) {
  const enDireccion = new URL(request.url).searchParams.get("t");
  const form = await request.formData().catch(() => null);
  const t = enDireccion || String(form?.get("t") ?? "");
  const id = enDireccion ? "" : String(form?.get("id") ?? "");
  const res = await alHub("/v1/alerts/remove", { token: t, id: id || null }).catch(() => null);
  // Si ya no existe, para la persona es lo mismo: no va a recibir nada.
  const ok = Boolean(res?.ok || res?.status === 404);
  if (enDireccion) return new Response(null, { status: ok ? 200 : 503 });
  const params = new URLSearchParams(id ? { t, hecho: ok ? "quitado" : "error" } : ok ? { hecho: "baja" } : { t, hecho: "error" });
  return NextResponse.redirect(new URL(`/avisos?${params}`, publicOrigin(request)), 303);
}

/** Quien abra a mano el enlace de baja llega a la página con el botón. */
export function GET(request: Request) {
  const t = new URL(request.url).searchParams.get("t") || "";
  return NextResponse.redirect(new URL(`/avisos?${new URLSearchParams({ t })}`, publicOrigin(request)), 303);
}
