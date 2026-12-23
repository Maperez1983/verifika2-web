import { PROPERTY_TYPES } from "@/lib/listings";
import type { Tarjeta } from "@/lib/portal/tarjeta";

export type Filtros = {
  texto: string;
  operacion: "" | "venta" | "alquiler";
  tipo: string;
  precioMax: number;
  habitaciones: number;
  extras: string[];
  orden: "recientes" | "precio_asc" | "precio_desc";
};

export const SIN_FILTROS: Filtros = {
  texto: "", operacion: "", tipo: "", precioMax: 0, habitaciones: 0, extras: [], orden: "recientes",
};

export const llano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const EXTRAS = ["Ascensor", "Garaje", "Trastero", "Terraza", "Piscina", "Amueblado", "Exterior"];
const NUMEROS: Record<string, number> = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5 };
const SOBRANTES = /\b(quiero|busco|un|una|unos|unas|el|la|los|las|de|del|en|con|por|para|y|que|tenga|cerca|zona|euros?|venta|comprar|alquiler|alquilar|a)\b|€/g;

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

  const precio = quita(/\b(?:hasta|menos de|maximo|max\.?|por debajo de)\s+(\d[\d.]*)\s*(mil\b|k\b)?/);
  if (precio) {
    const n = Number(precio[1].replace(/\./g, "")) * (precio[2] ? 1000 : 1);
    if (n > 0) f.precioMax = n;
  }
  const hab = quita(/\b(\d|un|una|dos|tres|cuatro|cinco)\s*(?:o mas\s*)?(?:habitacion(?:es)?|dormitorios?|hab\b\.?)/);
  if (hab) f.habitaciones = NUMEROS[hab[1]] ?? Number(hab[1]);

  const extras = EXTRAS.filter((e) => quita(new RegExp(`\\b(?:con )?${llano(e)}\\b`)));
  // «Garaje» a secas es el tipo de inmueble; «piso con garaje», una característica.
  const tipo = PROPERTY_TYPES.find(([valor]) => llano(valor) !== "garaje" && quita(new RegExp(`\\b${llano(valor)}s?\\b`)));
  if (tipo) f.tipo = tipo[0];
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
