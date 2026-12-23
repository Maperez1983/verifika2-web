import type { Tarjeta } from "@/lib/portal/tarjeta";

export const RONDAS = 5;
export const MINIMO = 3;

/** El día en España: el reto cambia a medianoche de aquí, no de Londres. */
export function hoy(fecha = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(fecha);
}

/** Las casas del día: las mismas para todo el mundo, para poder picarse. */
export function retoDelDia(todos: Tarjeta[], dia: string): Tarjeta[] {
  const venta = todos.filter((t) => t.operacion === "venta" && t.precio > 0 && t.fotos.length);
  const viviendas = venta.filter((t) => ["piso", "casa", "ático"].includes(t.tipo));
  const base = viviendas.length >= MINIMO ? viviendas : venta;
  if (base.length < MINIMO) return [];
  const orden = (id: string) => {
    let h = 2166136261;
    for (const c of dia + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  };
  return [...base].sort((a, b) => orden(a.id) - orden(b.id)).slice(0, RONDAS);
}

/** 100 si se clava; pierde dos puntos por cada 1 % de error. */
export function puntos(dicho: number, real: number) {
  return Math.max(0, Math.round(100 - (Math.abs(dicho - real) / real) * 200));
}

const MIN = 5000;
const MAX = 2000000;

/** La barra es logarítmica: de 100.000 a 200.000 hay tanto recorrido como de 500.000 a un millón. */
export function deBarra(v: number) {
  const n = MIN * (MAX / MIN) ** (v / 1000);
  const paso = n < 50000 ? 500 : n < 200000 ? 1000 : n < 600000 ? 5000 : 10000;
  return Math.round(n / paso) * paso;
}
export function aBarra(n: number) {
  return Math.round((Math.log(n / MIN) / Math.log(MAX / MIN)) * 1000);
}
