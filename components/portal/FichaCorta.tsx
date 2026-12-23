"use client";

import Link from "next/link";
import Carrusel from "@/components/portal/Carrusel";
import Corazon from "@/components/portal/Corazon";
import { datos, euros, type Tarjeta } from "@/lib/portal/tarjeta";

/** Un anuncio en una lista: foto, precio, lo básico. El resto está en su ficha. */
export default function FichaCorta({
  t, nota, prioridad = false,
}: {
  t: Tarjeta; nota?: string; prioridad?: boolean;
}) {
  return (
    <article className="group relative">
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-slate-200">
        <Carrusel fotos={t.fotos} titulo={t.titulo} tipo={t.tipo} prioridad={prioridad} sizes="(max-width: 640px) 92vw, (max-width: 1024px) 45vw, 380px" />
        <div className="absolute right-3 top-3 z-20"><Corazon t={t} /></div>
        {t.bajada ? (
          <p className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">
            Ha bajado {euros(t.bajada)}
          </p>
        ) : null}
      </div>
      {/* El enlace cubre el texto y no la foto: así deslizar fotos no abre la ficha. */}
      <Link href={`/inmuebles/${t.id}`} className="block pt-3">
        <span className="flex items-baseline justify-between gap-3">
          <span className="shrink-0 text-xl font-semibold tracking-tight">{t.precioLabel}</span>
          <span className="line-clamp-1 min-w-0 text-right text-xs font-medium text-slate-600">{t.sello === "Publicado" ? t.agencia : t.sello}</span>
        </span>
        <span className="block pt-0.5 text-sm font-medium text-slate-800">
          {[t.operacion === "alquiler" ? `${t.tipoLabel} en alquiler` : t.tipoLabel, ...datos(t)].join(" · ")}
        </span>
        <span className="line-clamp-1 block pt-0.5 text-sm text-slate-600 group-hover:underline">{t.lugar || t.titulo}</span>
        {nota ? <span className="line-clamp-1 block pt-1 text-xs font-medium text-[#8a6100]">{nota}</span> : null}
      </Link>
    </article>
  );
}
