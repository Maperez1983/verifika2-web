"use client";

import Link from "next/link";
import Avisame from "@/components/portal/Avisame";
import Compartir from "@/components/portal/Compartir";
import Fila from "@/components/portal/Fila";
import FichaCorta from "@/components/portal/FichaCorta";
import { paraTi } from "@/lib/portal/buscar";
import { borraTodo, guarda, olvida, useMemoria } from "@/lib/portal/memoria";
import { euros, type Tarjeta } from "@/lib/portal/tarjeta";

export default function Guardados({ todos, compartidos, avisos = false }: { todos: Tarjeta[]; compartidos: string[]; avisos?: boolean }) {
  const m = useMemoria();
  const ids = Object.keys(m.guardados);
  const mios = ids.map((id) => todos.find((t) => t.id === id)).filter((t): t is Tarjeta => Boolean(t));
  // Si el CRM no contesta no hay lista, y no se puede decir que hayan desaparecido.
  const idos = todos.length ? ids.filter((id) => !todos.some((t) => t.id === id)) : [];
  const lista = todos.filter((t) => compartidos.includes(t.id));
  const faltan = lista.filter((t) => !m.guardados[t.id]);
  const parecidos = paraTi(todos, ids, m.descartados).filter((s) => s.porque).slice(0, 8);

  return (
    <main className="flex-1 pb-14">
      <div className="mx-auto w-full max-w-7xl px-5 pt-8">
        {compartidos.length && !lista.length ? (
          <p className="mb-8 rounded-2xl bg-[#fdf3d7] p-5">
            {todos.length ? "Las casas que te han enviado ya no aparecen en el portal." : "Ahora mismo no podemos enseñarte la lista que te han enviado. Vuelve a intentarlo en unos minutos."}
          </p>
        ) : null}
        {lista.length ? (
          <section className="mb-12 rounded-3xl bg-[#fdf3d7] p-5 md:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">{lista.length === 1 ? "Te han enviado esta casa" : `Te han enviado estas ${lista.length} casas`}</h1>
              {faltan.length ? (
                <button type="button" onClick={() => guarda(...faltan)} className="h-11 rounded-full bg-[#0B1D33] px-5 text-sm font-semibold text-white">Guardar {faltan.length === 1 ? "la que me falta" : "todas"}</button>
              ) : <p className="text-sm font-medium">{lista.length === 1 ? "Ya la tienes guardada" : "Las tienes todas guardadas"}</p>}
            </div>
            <div className="grid gap-x-5 gap-y-8 pt-5 sm:grid-cols-2 lg:grid-cols-3">{lista.map((t) => <FichaCorta key={t.id} t={t} />)}</div>
            {lista.length < compartidos.length ? <p className="pt-5 text-sm">{compartidos.length - lista.length === 1 ? "Otra de las que te enviaron ya no aparece en el portal." : `Otras ${compartidos.length - lista.length} de las que te enviaron ya no aparecen en el portal.`}</p> : null}
          </section>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {lista.length ? <h2 className="text-3xl font-semibold tracking-tight">Tus guardados</h2> : <h1 className="text-3xl font-semibold tracking-tight">Tus guardados</h1>}
          {mios.length ? (
            <Compartir titulo="Casas que me gustan" texto="Mira las casas que he guardado:" ruta={`/guardados?lista=${mios.map((t) => t.id).join(",")}`} etiqueta="Enviar la lista a alguien" />
          ) : null}
        </div>

        {ids.length && !todos.length ? (
          <div className="pt-6">
            <p className="rounded-2xl bg-[#fdf3d7] p-5">{ids.length === 1 ? "Tu casa guardada sigue" : `Tus ${ids.length} guardados siguen`} aquí, pero ahora mismo no podemos enseñar sus fotos ni su precio. Vuelve a intentarlo en unos minutos.</p>
            <ul className="divide-y divide-[color:var(--border)] pt-3 text-sm">
              {ids.map((id) => <li key={id} className="py-3 font-medium">{m.guardados[id].titulo}<span className="block font-normal text-slate-600">{m.guardados[id].lugar}</span></li>)}
            </ul>
          </div>
        ) : null}

        {ids.length ? null : (
          <div className="mx-auto max-w-md py-16 text-center">
            <p className="text-xl font-semibold">Aún no has guardado ninguna</p>
            <p className="pt-2 text-slate-600">Toca el corazón de las que te gusten. Aquí verás si cambia su precio y podrás compararlas.</p>
            <Link href="/descubrir" className="mt-6 inline-flex h-12 items-center rounded-full bg-[#0B1D33] px-6 font-semibold text-white">Descubrir casas</Link>
          </div>
        )}

        <div className="grid gap-x-5 gap-y-9 pt-6 sm:grid-cols-2 lg:grid-cols-3">
          {mios.map((t) => {
            const dif = m.guardados[t.id].precio && t.precio ? t.precio - m.guardados[t.id].precio : 0;
            return <FichaCorta key={t.id} t={t} nota={dif ? `${dif < 0 ? "Ha bajado" : "Ha subido"} ${euros(Math.abs(dif))} desde que la guardaste` : undefined} />;
          })}
        </div>

        {avisos && mios.length ? (
          <div className="pt-8">
            <Avisame
              key={mios.map((t) => t.id).join()}
              que={{ tipo: "precio", casas: mios.slice(0, 60).map((t) => t.id) }}
              boton={mios.length === 1 ? "Avísame si baja de precio" : "Avísame si alguna baja de precio"}
              titulo="Te avisamos si baja de precio"
              detalle={mios.length === 1 ? "Te escribiremos si la agencia baja el precio de esta casa." : `Te escribiremos si baja alguna de las ${mios.length > 60 ? "60 primeras" : mios.length} casas que tienes ahora. Las que guardes después no entran en este aviso.`}
            />
          </div>
        ) : null}

        {idos.length ? (
          <section className="pt-10">
            <h2 className="text-lg font-semibold">Ya no aparecen en el portal</h2>
            <ul className="divide-y divide-[color:var(--border)] pt-2">
              {idos.map((id) => (
                <li key={id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>{m.guardados[id].titulo}<span className="block text-slate-600">{m.guardados[id].lugar}</span></span>
                  <button type="button" onClick={() => olvida(id)} className="h-11 shrink-0 px-2 font-semibold underline underline-offset-4">Quitar</button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {mios.length > 1 ? <Comparativa mios={mios} /> : null}
      </div>

      <Fila titulo="Se parecen a las tuyas" items={parecidos.map(({ t, porque }) => ({ t, nota: `Se parece a: ${porque!.titulo}` }))} />

      {ids.length || m.descartados.length ? (
        <div className="mx-auto w-full max-w-7xl px-5 pt-12 text-sm text-slate-600">
          <p>Tus guardados están solo en este navegador. Solo salen de aquí si envías tu lista (el enlace dice qué casas son, no quién eres) o si pides que te avisemos.</p>
          <button type="button" onClick={() => { if (window.confirm("¿Borrar todos tus guardados y descartados de este navegador?")) borraTodo(); }} className="h-11 font-semibold underline underline-offset-4">Borrar todo</button>
        </div>
      ) : null}
    </main>
  );
}

function Comparativa({ mios }: { mios: Tarjeta[] }) {
  const filas: Array<[string, (t: Tarjeta) => string]> = [
    ["Precio", (t) => t.precioLabel],
    ["Precio por m²", (t) => (t.precio && t.m2 ? euros(t.precio / t.m2) : "—")],
    ["Metros", (t) => (t.m2 ? `${t.m2.toLocaleString("es-ES", { maximumFractionDigits: 1 })} m²` : "—")],
    ["Habitaciones", (t) => (t.habitaciones ? String(t.habitaciones) : "—")],
    ["Baños", (t) => (t.banos ? String(t.banos) : "—")],
    ["Zona", (t) => t.lugar || "—"],
    ["Tiene", (t) => t.extras.join(", ") || "—"],
    ["Comprobaciones", (t) => (t.sello === "Publicado" ? "Ninguna registrada" : t.sello)],
  ];
  return (
    <section className="pt-12">
      <h2 className="text-2xl font-semibold tracking-tight">Compáralas</h2>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-[color:var(--border)] bg-white" tabIndex={0} role="region" aria-label="Comparativa de tus guardados">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr>
              <td className="sticky left-0 z-10 bg-white p-3" />
              {mios.map((t) => (
                <th key={t.id} scope="col" className="min-w-[160px] p-3 align-bottom font-semibold">
                  <Link href={`/inmuebles/${t.id}`} className="line-clamp-2 underline underline-offset-4">{t.titulo}</Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map(([nombre, valor]) => (
              <tr key={nombre} className="border-t border-[color:var(--border)]">
                <th scope="row" className="sticky left-0 z-10 bg-white p-3 font-medium text-slate-600">{nombre}</th>
                {mios.map((t) => <td key={t.id} className="p-3 align-top tabular-nums">{valor(t)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
