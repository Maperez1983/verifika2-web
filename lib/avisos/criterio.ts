import { PROPERTY_TYPES } from "@/lib/listings";
import { aDireccion, EXTRAS, filtra, filtrosDe, type Filtros } from "@/lib/portal/buscar";
import { euros, type Tarjeta } from "@/lib/portal/tarjeta";

export type Tipo = "busqueda" | "precio";
/** `{ id del anuncio: último precio que conoce la persona }`. */
export type Visto = Record<string, number>;

const sinTelefonos = (s: string) => (s.replace(/\P{N}/gu, "").length > 5 ? s.replace(/\p{N}/gu, " ") : s);

/**
 * La búsqueda, limpia. El texto acaba en un correo que cualquiera puede pedir para otra
 * dirección: fuera todo lo que pueda parecer un enlace o un teléfono.
 */
export function limpiaBusqueda(direccion: string, extrasQueHay: string[]): Filtros {
  const f = filtrosDe(new URLSearchParams(direccion.slice(0, 1000)));
  return {
    ...f,
    orden: "recientes",
    texto: sinTelefonos(f.texto).replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60),
    precioMax: Math.min(Math.round(f.precioMax), 100_000_000),
    habitaciones: Math.min(Math.round(f.habitaciones), 20),
    banos: Math.min(Math.round(f.banos), 20),
    extras: [...new Set(f.extras)].filter((e) => EXTRAS.includes(e) || extrasQueHay.includes(e)).sort(),
  };
}

export const criterioDe = (f: Filtros) => aDireccion(f).split("?")[1] || "";

export function resumenDe(f: Filtros) {
  const partes = [
    PROPERTY_TYPES.find(([v]) => v === f.tipo)?.[1] || "Cualquier inmueble",
    f.operacion ? `en ${f.operacion}` : "",
  ].filter(Boolean).join(" ");
  return [
    partes,
    f.habitaciones ? `${f.habitaciones} o más hab.` : "",
    f.banos ? `${f.banos} o más baños` : "",
    f.precioMax ? `hasta ${euros(f.precioMax)}` : "",
    ...f.extras.map((e) => e.toLowerCase()),
    f.texto ? `«${f.texto}»` : "",
  ].filter(Boolean).join(" · ");
}

export const precios = (ts: Tarjeta[]): Visto => Object.fromEntries(ts.map((t) => [t.id, t.precio || 0]));

/** Qué hay que contar de un aviso, y cómo queda lo que la persona ya sabe. */
export function novedadesDe(aviso: { kind: Tipo; criteria: string; seen: Visto }, todos: Tarjeta[]) {
  if (aviso.kind === "busqueda") {
    const nuevas = filtra(todos, filtrosDe(new URLSearchParams(aviso.criteria))).filter((t) => !(t.id in aviso.seen));
    return { novedades: nuevas.map((t) => ({ t, antes: 0 })), visto: { ...aviso.seen, ...precios(nuevas) } };
  }
  const visto = { ...aviso.seen };
  const novedades: Array<{ t: Tarjeta; antes: number }> = [];
  for (const t of todos) {
    const antes = aviso.seen[t.id];
    // «A consultar» llega como 0: no es una bajada, ni un precio que recordar.
    if (antes === undefined || !t.precio || t.precio === antes) continue;
    if (antes && t.precio < antes) novedades.push({ t, antes });
    visto[t.id] = t.precio;
  }
  return { novedades, visto };
}
