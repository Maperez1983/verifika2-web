"use client";

import Link from "next/link";
import FichaCorta from "@/components/portal/FichaCorta";
import type { Tarjeta } from "@/lib/portal/tarjeta";

/** Una fila de anuncios que se desliza de lado. */
export default function Fila({
  titulo, texto, items, verTodo, prioridad = false,
}: {
  titulo: string; texto?: string; items: Array<{ t: Tarjeta; nota?: string }>; verTodo?: string; prioridad?: boolean;
}) {
  if (!items.length) return null;
  return (
    <section className="pt-10">
      <div className="mx-auto flex w-full max-w-7xl items-end justify-between gap-4 px-5">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{titulo}</h2>
          {texto ? <p className="pt-1 text-sm text-slate-600">{texto}</p> : null}
        </div>
        {verTodo ? <Link href={verTodo} className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold underline underline-offset-4">Ver todos</Link> : null}
      </div>
      <div className="v2-pista mx-auto flex max-w-7xl snap-x scroll-px-5 gap-4 overflow-x-auto px-5 pt-4">
        {items.map(({ t, nota }, n) => (
          <div key={t.id} className="w-[82vw] max-w-[340px] shrink-0 snap-start sm:w-[320px]">
            <FichaCorta t={t} nota={nota} prioridad={prioridad && n < 2} />
          </div>
        ))}
      </div>
    </section>
  );
}
