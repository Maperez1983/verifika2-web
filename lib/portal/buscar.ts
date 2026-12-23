import { PROPERTY_TYPES } from "@/lib/listings";
import { type Tarjeta } from "@/lib/portal/tarjeta";

export type Filtros = {
  texto: string;
  operacion: "" | "venta" | "alquiler";
  tipo: string;
  precioMax: number;
  habitaciones: number;
  banos: number;
  extras: string[];
  orden: "recientes" | "precio_asc" | "precio_desc";
};

export const SIN_FILTROS: Filtros = {
  texto: "", operacion: "", tipo: "", precioMax: 0, habitaciones: 0, banos: 0, extras: [], orden: "recientes",
};

/**
 * Los filtros salen siempre de la dirección: así volver atrás, recargar o compartir
 * enseña lo mismo. `q` es una frase libre; `ciudad` viene de enlaces antiguos.
 */
export function filtrosDe(p: { get(clave: string): string | null }): Filtros {
  const texto = (clave: string) => (p.get(clave) || "").trim().slice(0, 200);
  const numero = (clave: string) => Math.max(0, Number(texto(clave)) || 0);
  const operacion = texto("operacion");
  const tipo = texto("tipo").toLowerCase();
  const orden = texto("orden");
  return {
    ...SIN_FILTROS,
    ...(texto("q") ? entiende(texto("q")) : {}),
    ...(texto("texto") || texto("ciudad") ? { texto: texto("texto") || texto("ciudad") } : {}),
    ...(operacion === "venta" || operacion === "alquiler" ? { operacion } : {}),
    ...(PROPERTY_TYPES.some(([v]) => v === tipo) ? { tipo } : {}),
    ...(numero("hasta") ? { precioMax: numero("hasta") } : {}),
    ...(numero("hab") ? { habitaciones: numero("hab") } : {}),
    ...(numero("banos") ? { banos: numero("banos") } : {}),
    ...(texto("con") ? { extras: texto("con").split(",").filter(Boolean) } : {}),
    ...(orden === "precio_asc" || orden === "precio_desc" ? { orden } : {}),
  };
}

export function aDireccion(f: Filtros) {
  const p = new URLSearchParams();
  if (f.texto) p.set("texto", f.texto);
  if (f.operacion) p.set("operacion", f.operacion);
  if (f.tipo) p.set("tipo", f.tipo);
  if (f.precioMax) p.set("hasta", String(f.precioMax));
  if (f.habitaciones) p.set("hab", String(f.habitaciones));
  if (f.banos) p.set("banos", String(f.banos));
  if (f.extras.length) p.set("con", f.extras.join(","));
  if (f.orden !== "recientes") p.set("orden", f.orden);
  return p.size ? `/inmuebles?${p}` : "/inmuebles";
}

export const llano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const EXTRAS = ["Ascensor", "Garaje", "Trastero", "Terraza", "Piscina", "Amueblado", "Exterior"];
// Como lo dice la gente → el tipo con que lo publica el portal.
const SINONIMOS: Record<string, RegExp> = {
  casa: /\b(?:chalets?|adosad[oa]s?|paread[oa]s?|villas?|unifamiliar(?:es)?)\b/,
  piso: /\b(?:apartamentos?|estudios?|lofts?|duplex)\b/,
};
const NUMEROS: Record<string, number> = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5 };
const SOBRANTES = /\b(quiero|busco|un|una|unos|unas|el|la|los|las|de|del|en|con|por|para|y|o|que|tenga|cerca|zona|viviendas?|euros?|venta|comprar|alquiler|alquilar|a)\b|€/g;

/**
 * Entiende «piso de 3 habitaciones con terraza en Torremolinos hasta 300.000».
 * Son reglas, no IA: lo que no reconoce se queda como texto a buscar.
 */
export function entiende(frase: string): Partial<Filtros> {
  let resto = ` ${llano(frase)} `;
  const f: Partial<Filtros> = {};
  const quita = (re: RegExp) => {
    const m = resto.match(re);
    if (m) resto = resto.replace(m[0], " ");
    return m;
  };

  if (/\b(alquiler|alquilar)\b/.test(resto)) f.operacion = "alquiler";
  else if (/\b(venta|comprar)\b/.test(resto)) f.operacion = "venta";

  // «200.000», «200,000», «200000», «200 mil». Vale con «hasta», «entre … y …» (cuenta el
  // tope) o suelto, si lleva moneda o es tan grande que solo puede ser un precio.
  const N = "(\\d{1,3}(?:[.,]\\d{3})+|\\d+)\\s*(mil\\b|k\\b)?";
  const importe = (n: string, mil?: string) => Number(n.replace(/[.,]/g, "")) * (mil ? 1000 : 1);
  const entre = quita(new RegExp(`\\bentre\\s+${N}\\s*(?:€|euros?)?\\s*y\\s+${N}\\s*(?:€|euros?)?`));
  const tope = entre ? null : quita(new RegExp(`\\b(?:hasta|menos de|maximo|max\\.?|por debajo de)\\s+(?:de\\s+)?${N}`));
  const suelto = entre || tope ? null : quita(new RegExp(`\\b${N}\\s*(?:€|euros?\\b)`)) || quita(/\b(\d{1,4})\s*(mil\b|k\b)/) || quita(/\b(\d{2,3}(?:[.,]\d{3})+|\d{5,})\b/);
  if (entre) f.precioMax = importe(entre[3], entre[4]);
  else if (tope || suelto) f.precioMax = importe((tope || suelto)![1], (tope || suelto)![2]);
  const hab = quita(/\b(\d|un|una|dos|tres|cuatro|cinco)\s*(?:o mas\s*)?(?:habitacion(?:es)?|dormitorios?|hab\b\.?)/);
  if (hab) f.habitaciones = NUMEROS[hab[1]] ?? Number(hab[1]);

  const banos = quita(/\b(\d|un|una|dos|tres|cuatro|cinco)\s*(?:o mas\s*)?banos?\b/);
  if (banos) f.banos = NUMEROS[banos[1]] ?? Number(banos[1]);
  if (quita(/\b(?:baratos?|baratas?|economicos?|economicas?)\b/)) f.orden = "precio_asc";

  const extras = EXTRAS.filter((e) => quita(new RegExp(`\\b(?:con )?${llano(e)}\\b`)));
  // «Garaje» a secas es el tipo de inmueble; «piso con garaje», una característica.
  const tipo = PROPERTY_TYPES.find(([valor]) => llano(valor) !== "garaje" && quita(new RegExp(`\\b${llano(valor)}s?\\b`)));
  const parecidoA = Object.entries(SINONIMOS).filter(([, re]) => quita(re))[0];
  if (tipo) f.tipo = tipo[0];
  else if (parecidoA) f.tipo = parecidoA[0];
  else if (extras.includes("Garaje") && !/\bcon garaje\b/.test(llano(frase)) && !f.habitaciones) {
    f.tipo = "garaje";
    extras.splice(extras.indexOf("Garaje"), 1);
  }
  if (extras.length) f.extras = extras;
  f.texto = resto.replace(SOBRANTES, " ").replace(/\s+/g, " ").trim();
  return f;
}

export function filtra(todos: Tarjeta[], f: Filtros): Tarjeta[] {
  const palabras = llano(f.texto).split(/\s+/).filter(Boolean);
  return todos
    .filter((t) => {
      if (f.operacion && t.operacion !== f.operacion) return false;
      if (f.tipo && t.tipo !== f.tipo) return false;
      if (f.precioMax && (!t.precio || t.precio > f.precioMax)) return false;
      if (f.habitaciones && t.habitaciones < f.habitaciones) return false;
      if (f.banos && t.banos < f.banos) return false;
      if (f.extras.some((e) => !t.extras.includes(e))) return false;
      const hay = llano(`${t.titulo} ${t.lugar} ${t.tipoLabel}`);
      return palabras.every((p) => hay.includes(p));
    })
    .sort((a, b) =>
      f.orden === "precio_asc" ? a.precio - b.precio
      : f.orden === "precio_desc" ? b.precio - a.precio
      : b.publicado.localeCompare(a.publicado));
}

/** Cuánto se parecen dos anuncios, de 0 a 1. Manda la operación: nadie mezcla compra y alquiler. */
export function parecido(a: Tarjeta, b: Tarjeta): number {
  if (a.operacion !== b.operacion) return 0;
  const precio = a.precio && b.precio ? Math.max(0, 1 - Math.abs(Math.log(a.precio / b.precio)) / 0.7) : 0;
  return (
    (a.tipo === b.tipo ? 0.3 : 0) +
    precio * 0.35 +
    (a.lugar === b.lugar ? 0.2 : a.ciudad === b.ciudad ? 0.12 : 0) +
    (a.habitaciones && Math.abs(a.habitaciones - b.habitaciones) <= 1 ? 0.15 : 0)
  );
}

/** Ordena lo que aún no se ha guardado ni descartado según lo guardado, y dice por qué. */
export function paraTi(todos: Tarjeta[], guardados: string[], descartados: string[]) {
  const gustan = todos.filter((t) => guardados.includes(t.id));
  return todos
    .filter((t) => !guardados.includes(t.id) && !descartados.includes(t.id))
    .map((t) => {
      const mejor = gustan
        .map((g) => ({ g, p: parecido(t, g) }))
        .sort((x, y) => y.p - x.p)[0];
      return { t, puntos: mejor?.p ?? 0, porque: mejor && mejor.p >= 0.5 ? mejor.g : null };
    })
    .sort((x, y) => y.puntos - x.puntos);
}
