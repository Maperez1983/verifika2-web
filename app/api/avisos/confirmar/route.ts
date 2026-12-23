import { NextResponse } from "next/server";
import { alHub } from "@/lib/avisos/envio";
import { publicOrigin } from "@/lib/http";

// Se confirma con un botón y no al abrir el enlace: hay programas de correo que abren
// los enlaces solos para revisarlos.
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const t = String(form?.get("t") ?? "");
  const res = await alHub("/v1/alerts/confirm", { token: t, id: String(form?.get("id") ?? ""), agency_contact: form?.get("agencia") === "1" }).catch(() => null);
  const hecho = res?.ok ? "confirmado" : res?.status === 404 ? "caducado" : "error";
  return NextResponse.redirect(new URL(`/avisos?${new URLSearchParams({ t, hecho })}`, publicOrigin(request)), 303);
}
