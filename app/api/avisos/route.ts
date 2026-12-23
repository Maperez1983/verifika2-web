import { NextResponse } from "next/server";
import { enviaConfirmacion, hayCorreo } from "@/lib/avisos/correo";
import { criterioDe, limpiaBusqueda, precios, resumenDe } from "@/lib/avisos/criterio";
import { alHub } from "@/lib/avisos/envio";
import { fetchPortalListings } from "@/lib/crmPortal";
import { PRIVACIDAD_VERSION } from "@/lib/legal";
import { filtra } from "@/lib/portal/buscar";
import { aTarjeta } from "@/lib/portal/tarjeta";

// Freno en memoria por conexión y total: el formulario envía correos a quien se le diga.
const HORA = 60 * 60_000;
const peticiones = new Map<string, number[]>();
function demasiadas(clave: string, maximo: number) {
  const ahora = Date.now();
  if (peticiones.size > 5000) {
    for (const [k, v] of peticiones) if (v[v.length - 1] < ahora - HORA) peticiones.delete(k);
  }
  const recientes = (peticiones.get(clave) || []).filter((t) => t > ahora - HORA);
  if (recientes.length >= maximo) return true;
  peticiones.set(clave, [...recientes, ahora]);
  return false;
}

const falla = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

export async function POST(request: Request) {
  if (!hayCorreo()) return falla(503, "Ahora mismo no podemos guardar avisos.");
  // Solo JSON: un formulario de otra web no puede enviarlo sin permiso.
  if (!request.headers.get("content-type")?.includes("application/json")) return falla(415, "Petición no válida.");
  const texto = await request.text();
  if (texto.length > 10_000) return falla(413, "Petición no válida.");
  let b: Record<string, unknown>;
  try {
    b = Object(JSON.parse(texto));
  } catch {
    return falla(400, "Petición no válida.");
  }

  const email = String(b.email ?? "").trim();
  if (!/^\S+@\S+\.\S{2,}$/.test(email) || email.length > 254) return falla(400, "Revisa el correo: parece que falta algo.");
  if (b.acepta !== true) return falla(400, "Marca la casilla de privacidad para que podamos guardar tu aviso.");
  if (b.privacidad !== PRIVACIDAD_VERSION) return falla(409, "Hemos actualizado la política de privacidad. Recarga la página y acéptala de nuevo.");

  const conexion = (request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sin-ip";
  // En IPv6 cada casa tiene un bloque entero (/64): se cuenta el bloque, no la dirección.
  const origen = conexion.includes("::") ? conexion.split("::")[0].split(":").slice(0, 4).join(":") : conexion.includes(":") ? conexion.split(":").slice(0, 4).join(":") : conexion;
  if (demasiadas(`ip:${origen}`, 10) || demasiadas("todas", 300)) return falla(429, "Ahora mismo hay demasiadas peticiones de avisos. Prueba dentro de una hora.");

  try {
    const todos = (await fetchPortalListings({ limit: 300, galeria: true })).map(aTarjeta);
    if (!todos.length) return falla(503, "Ahora mismo no podemos guardar avisos. Inténtalo en unos minutos.");

    let aviso: { kind: string; criteria: string; label: string; seen: Record<string, number> };
    if (b.tipo === "precio") {
      const pedidas = new Set((Array.isArray(b.casas) ? b.casas : []).slice(0, 60).map(String));
      const casas = todos.filter((t) => pedidas.has(t.id));
      if (!casas.length) return falla(404, "Esa casa ya no aparece en el portal.");
      aviso = {
        kind: "precio",
        criteria: casas.map((t) => t.id).sort().join(",").slice(0, 2000),
        label: casas.length === 1 ? `Bajada de precio: ${casas[0].titulo}`.slice(0, 200) : `Bajada de precio de ${casas.length} casas`,
        seen: precios(casas),
      };
    } else {
      const f = limpiaBusqueda(String(b.busqueda ?? ""), [...new Set(todos.flatMap((t) => t.extras))]);
      aviso = { kind: "busqueda", criteria: criterioDe(f), label: resumenDe(f), seen: precios(filtra(todos, f)) };
    }

    const res = await alHub("/v1/alerts", { email, ...aviso, privacy_version: PRIVACIDAD_VERSION });
    if (res.status === 400) return falla(400, "Revisa el correo: parece que falta algo.");
    if (!res.ok) throw new Error(`hub_${res.status}`);
    const r = (await res.json()) as { send?: boolean; id?: string; token?: string };
    if (r.send && r.id && r.token) {
      try {
        await enviaConfirmacion({ email, token: r.token, id: r.id, resumen: aviso.label });
      } catch (error) {
        await alHub("/v1/alerts/discard", { id: r.id }).catch(() => null);
        throw error;
      }
    }
    // La misma respuesta siempre: así nadie averigua si un correo ya está apuntado.
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[avisos] alta fallida", (error as { code?: string })?.code || (error as Error)?.name || "error");
    return falla(502, "Ahora mismo no podemos guardar tu aviso. Inténtalo en unos minutos.");
  }
}
