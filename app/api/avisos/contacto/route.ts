import { NextResponse } from "next/server";
import { alHub } from "@/lib/avisos/envio";
import { publicOrigin } from "@/lib/http";

/** Retira el permiso para que la agencia le escriba. Los avisos siguen. */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const t = String(form?.get("t") ?? "");
  const res = await alHub("/v1/alerts/withdraw-contact", { token: t }).catch(() => null);
  const hecho = res?.ok ? "sin_contacto" : res?.status === 404 ? "caducado" : "error";
  return NextResponse.redirect(new URL(`/avisos?${new URLSearchParams({ t, hecho })}`, publicOrigin(request)), 303);
}
