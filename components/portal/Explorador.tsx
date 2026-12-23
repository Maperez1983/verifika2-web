"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import FichaCorta from "@/components/portal/FichaCorta";
import { IcoEquis, IcoLupa } from "@/components/portal/Iconos";
import { PROPERTY_TYPES } from "@/lib/listings";
import { entiende, filtra, SIN_FILTROS, type Filtros } from "@/lib/portal/buscar";
import { euros, type Tarjeta } from "@/lib/portal/tarjeta";

const TOPES_VENTA = [100000, 150000, 200000, 250000, 300000, 400000, 500000, 750000];
const TOPES_ALQUILER = [600, 800, 1000, 1200, 1500, 2000];

/** Los filtros van en la dirección: así se puede compartir la búsqueda o volver atrás. */
function aDireccion(f: Filtros) {
  const p = new URLSearchParams();
  if (f.texto) p.set("texto", f.texto);
  if (f.operacion) p.set("operacion", f.operacion);
  if (f.tipo) p.set("tipo", f.tipo);
  if (f.precioMax) p.set("hasta", String(f.precioMax));
  if (f.habitaciones) p.set("hab", String(f.habitaciones));
  if (f.extras.length) p.set("con", f.extras.join(","));
  if (f.orden !== "recientes") p.set("orden", f.orden);
  return p.size ? `/inmuebles?${p}` : "/inmuebles";
}

export default function Explorador({ todos, inicial }: { todos: Tarjeta[]; inicial: Filtros }) {
  const [f, setF] = useState(inicial);
  const [frase, setFrase] = useState("");
  const vistos = useMemo(() => filtra(todos, f), [todos, f]);
  const pon = (cambio: Partial<Filtros>) => {
    const nuevo = { ...f, ...cambio };
    setF(nuevo);
    window.history.replaceState(null, "", aDireccion(nuevo));
  };

  const tipos = PROPERTY_TYPES.filter(([v]) => todos.some((t) => t.tipo === v));
  const extras = [...new Set(todos.flatMap((t) => t.extras))];
  const hayAlquiler = todos.some((t) => t.operacion === "alquiler") && todos.some((t) => t.operacion === "venta");
  const topes = f.operacion === "alquiler" ? TOPES_ALQUILER : TOPES_VENTA;
  const nombreTipo = PROPERTY_TYPES.find(([v]) => v === f.tipo)?.[1];

  const puestos: Array<[string, Partial<Filtros>]> = [];
  if (f.operacion) puestos.push([f.operacion === "alquiler" ? "Alquiler" : "Venta", { operacion: "", precioMax: 0 }]);
  if (nombreTipo) puestos.push([nombreTipo, { tipo: "" }]);
  if (f.habitaciones) puestos.push([`${f.habitaciones} o más hab.`, { habitaciones: 0 }]);
  if (f.precioMax) puestos.push([`Hasta ${euros(f.precioMax)}`, { precioMax: 0 }]);
  f.extras.forEach((e) => puestos.push([e, { extras: f.extras.filter((x) => x !== e) }]));
  if (f.texto) puestos.push([`«${f.texto}»`, { texto: "" }]);

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-5 pb-14 pt-6">
      <h1 className="text-3xl font-semibold tracking-tight">Inmuebles</h1>

      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (!frase.trim()) return;
          pon({ ...SIN_FILTROS, orden: f.orden, ...entiende(frase) });
          setFrase("");
        }}
        className="mt-4 flex items-center gap-2 rounded-2xl border border-slate-400 bg-white p-1.5"
      >
        <label className="sr-only" htmlFor="q">Qué buscas</label>
        <input
          id="q"
          value={frase}
          onChange={(e) => setFrase(e.target.value)}
          placeholder="Piso con ascensor en Málaga hasta 250.000"
          autoComplete="off"
          enterKeyHint="search"
          className="h-11 min-w-0 flex-1 rounded-xl px-3 text-base placeholder:text-slate-500"
        />
        <button type="submit" aria-label="Buscar" className="inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0B1D33] text-white">
          <IcoLupa />
        </button>
      </form>

      <div className="v2-pista -mx-5 flex gap-2 overflow-x-auto px-5 pt-3">
        {hayAlquiler ? (
          <Elige etiqueta="Operación" valor={f.operacion} opciones={[["", "Venta y alquiler"], ["venta", "Venta"], ["alquiler", "Alquiler"]]} alCambiar={(v) => pon({ operacion: v as Filtros["operacion"], precioMax: 0 })} />
        ) : null}
        {tipos.length > 1 ? <Elige etiqueta="Tipo" valor={f.tipo} opciones={[["", "Cualquier tipo"], ...tipos]} alCambiar={(tipo) => pon({ tipo })} /> : null}
        <Elige
          etiqueta="Precio máximo"
          valor={String(f.precioMax || "")}
          opciones={[["", "Cualquier precio"], ...[...new Set([...topes, f.precioMax])].filter(Boolean).sort((a, b) => a - b).map((n): [string, string] => [String(n), `Hasta ${euros(n)}`])]}
          alCambiar={(v) => pon({ precioMax: Number(v) || 0 })}
        />
        <Elige etiqueta="Habitaciones" valor={String(f.habitaciones || "")} opciones={[["", "Habitaciones"], ["1", "1 o más"], ["2", "2 o más"], ["3", "3 o más"], ["4", "4 o más"], ["5", "5 o más"]]} alCambiar={(v) => pon({ habitaciones: Number(v) || 0 })} />
        {extras.map((e) => {
          const puesto = f.extras.includes(e);
          return (
            <button
              key={e}
              type="button"
              aria-pressed={puesto}
              onClick={() => pon({ extras: puesto ? f.extras.filter((x) => x !== e) : [...f.extras, e] })}
              className={`h-11 shrink-0 rounded-full border px-4 text-sm font-medium ${puesto ? "border-[#0B1D33] bg-[#0B1D33] text-white" : "border-slate-300 bg-white hover:border-slate-500"}`}
            >
              {e}
            </button>
          );
        })}
      </div>

      {puestos.length ? (
        <div className="flex flex-wrap items-center gap-2 pt-4">
          {puestos.map(([texto, quita]) => (
            <button key={texto} type="button" onClick={() => pon(quita)} aria-label={`Quitar ${texto}`} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#fdf3d7] pl-3.5 pr-2.5 text-sm font-medium text-[#5a4300]">
              {texto} <IcoEquis className="h-4 w-4" />
            </button>
          ))}
          <button type="button" onClick={() => pon({ ...SIN_FILTROS, orden: f.orden })} className="h-9 px-2 text-sm font-semibold underline underline-offset-4">Quitar todo</button>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 pt-6">
        <p aria-live="polite" className="text-sm font-medium text-slate-700">
          {vistos.length === 1 ? "1 inmueble" : `${vistos.length} inmuebles`}
        </p>
        <Elige etiqueta="Orden" valor={f.orden} opciones={[["recientes", "Más recientes"], ["precio_asc", "Más baratos"], ["precio_desc", "Más caros"]]} alCambiar={(v) => pon({ orden: v as Filtros["orden"] })} />
      </div>

      {vistos.length ? (
        <div className="grid gap-x-5 gap-y-9 pt-4 sm:grid-cols-2 lg:grid-cols-3">
          {vistos.map((t, n) => <FichaCorta key={t.id} t={t} prioridad={n < 2} />)}
        </div>
      ) : (
        <div className="mx-auto max-w-lg py-16 text-center">
          <p className="text-xl font-semibold">{todos.length ? "No hay nada con esos filtros" : "No hay inmuebles que enseñar ahora mismo"}</p>
          <p className="pt-2 text-slate-600">{todos.length ? "Quita alguno de los de arriba, o mira las casas una a una." : "Vuelve a intentarlo en unos minutos."}</p>
          {todos.length ? <Link href="/descubrir" className="mt-5 inline-flex h-12 items-center rounded-full bg-[#0B1D33] px-6 font-semibold text-white">Descubrir casas</Link> : null}
        </div>
      )}
    </main>
  );
}

function Elige({ etiqueta, valor, opciones, alCambiar }: {
  etiqueta: string; valor: string; opciones: ReadonlyArray<readonly [string, string]>; alCambiar: (v: string) => void;
}) {
  return (
    <select
      aria-label={etiqueta}
      value={valor}
      onChange={(e) => alCambiar(e.target.value)}
      className={`h-11 shrink-0 rounded-full border bg-white px-4 text-sm font-medium ${valor && etiqueta !== "Orden" ? "border-[#0B1D33]" : "border-slate-300"}`}
    >
      {opciones.map(([v, texto]) => <option key={v} value={v}>{texto}</option>)}
    </select>
  );
}
