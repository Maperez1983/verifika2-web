"use client";

import { useSyncExternalStore } from "react";
import type { Tarjeta } from "@/lib/portal/tarjeta";

/*
 * Lo que recuerda el portal de quien mira: guardados, descartados y última visita.
 * Vive solo en su navegador (localStorage); sale únicamente si envía su lista o pide un aviso. La fecha de
 * visita se apunta únicamente cuando ya ha guardado algo: quien solo pasa no deja rastro.
 */
export type Guardado = { precio: number; titulo: string; lugar: string; cuando: string };
type Memoria = {
  guardados: Record<string, Guardado>;
  descartados: string[];
  /** Cuándo vino la vez anterior y cuándo empezó esta. */
  anterior: string;
  ahora: string;
};

const CLAVE = "v2_guardados";
const VACIA: Memoria = { guardados: {}, descartados: [], anterior: "", ahora: "" };
const UNA_VISITA = 30 * 60 * 1000;

let actual: Memoria | null = null;
const oyentes = new Set<() => void>();

function lee(): Memoria {
  if (actual) return actual;
  let leida: Memoria = VACIA;
  try {
    const crudo = JSON.parse(localStorage.getItem(CLAVE) || "null");
    if (crudo && typeof crudo === "object") {
      leida = {
        guardados: crudo.guardados && typeof crudo.guardados === "object" ? crudo.guardados : {},
        descartados: Array.isArray(crudo.descartados) ? crudo.descartados.map(String) : [],
        anterior: String(crudo.anterior || ""),
        ahora: String(crudo.ahora || ""),
      };
    }
  } catch {}
  // Media hora sin moverse es otra visita: lo de antes pasa a ser «la vez anterior».
  if (Object.keys(leida.guardados).length && Date.now() - (Date.parse(leida.ahora) || 0) > UNA_VISITA) {
    leida = { ...leida, anterior: leida.ahora, ahora: new Date().toISOString() };
    escribe(leida);
  }
  actual = leida;
  return leida;
}

function escribe(m: Memoria) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(m));
  } catch {}
}

function cambia(f: (m: Memoria) => Memoria) {
  actual = f(lee());
  escribe(actual);
  oyentes.forEach((o) => o());
}

function escucha(o: () => void) {
  oyentes.add(o);
  // Otra pestaña ha guardado algo.
  const fuera = (e: StorageEvent) => {
    if (e.key !== CLAVE) return;
    actual = null;
    o();
  };
  window.addEventListener("storage", fuera);
  return () => {
    oyentes.delete(o);
    window.removeEventListener("storage", fuera);
  };
}

export function useMemoria() {
  return useSyncExternalStore(escucha, lee, () => VACIA);
}

const ficha = (t: Tarjeta): Guardado => ({
  precio: t.precio, titulo: t.titulo, lugar: t.lugar, cuando: new Date().toISOString(),
});

export function guarda(...ts: Tarjeta[]) {
  cambia((m) => ({
    ...m,
    ahora: m.ahora || new Date().toISOString(),
    guardados: { ...m.guardados, ...Object.fromEntries(ts.filter((t) => !m.guardados[t.id]).map((t) => [t.id, ficha(t)])) },
    descartados: m.descartados.filter((id) => !ts.some((t) => t.id === id)),
  }));
}

export function olvida(id: string) {
  cambia((m) => {
    const guardados = { ...m.guardados };
    delete guardados[id];
    return { ...m, guardados };
  });
}

export function descarta(id: string) {
  cambia((m) => ({ ...m, descartados: [...m.descartados.filter((x) => x !== id), id].slice(-500) }));
}

/** Deshace un «no me interesa»; si estaba guardada, vuelve con el precio que tenía entonces. */
export function recupera(id: string, previo?: Guardado) {
  cambia((m) => ({
    ...m,
    descartados: m.descartados.filter((x) => x !== id),
    guardados: previo ? { ...m.guardados, [id]: previo } : m.guardados,
  }));
}

export function recuperaDescartados() {
  cambia((m) => ({ ...m, descartados: [] }));
}

export function borraTodo() {
  cambia(() => VACIA);
  try {
    localStorage.removeItem(CLAVE);
    localStorage.removeItem("v2_reto_mejor");
  } catch {}
}
