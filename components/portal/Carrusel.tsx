"use client";

import { useRef, useState } from "react";
import Foto from "@/components/portal/Foto";
import { IcoFlecha } from "@/components/portal/Iconos";

/**
 * Fotos que se pasan con el dedo o con las flechas. Solo se cargan la que se ve y las
 * vecinas: con doce fotos por anuncio, el móvil bajaría megas que nadie mira.
 */
export default function Carrusel({
  fotos, titulo, tipo, sizes, prioridad = false, alPulsar,
}: {
  fotos: string[]; titulo: string; tipo: string; sizes: string; prioridad?: boolean;
  alPulsar?: (indice: number) => void;
}) {
  const pista = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const total = fotos.length;
  const ve = (n: number) => {
    const el = pista.current;
    if (el) el.scrollTo({ left: el.clientWidth * Math.max(0, Math.min(total - 1, n)), behavior: "smooth" });
  };

  if (!total) return <Foto alt="" sizes={sizes} tipo={tipo} />;
  return (
    <div className="group/fotos absolute inset-0">
      <div
        ref={pista}
        role="group"
        aria-label={`Fotos de ${titulo}`}
        className="v2-pista flex h-full snap-x snap-mandatory overflow-x-auto"
        onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
        onClick={alPulsar ? () => alPulsar(i) : undefined}
      >
        {fotos.map((foto, n) => (
          <div key={foto} className="relative h-full w-full shrink-0 snap-center snap-always bg-slate-200">
            {Math.abs(n - i) <= 1 ? (
              <Foto src={foto} alt={`${titulo}, foto ${n + 1} de ${total}`} sizes={sizes} prioridad={prioridad && n === 0} tipo={tipo} />
            ) : null}
          </div>
        ))}
      </div>
      {total > 1 ? (
        <>
          <p className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium tabular-nums text-white">
            {i + 1}/{total}
          </p>
          {[true, false].map((izq) => (
            <button
              key={String(izq)}
              type="button"
              aria-label={izq ? "Foto anterior" : "Foto siguiente"}
              disabled={izq ? i === 0 : i === total - 1}
              onClick={() => ve(i + (izq ? -1 : 1))}
              className={`absolute top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-[#0B1D33] opacity-0 shadow transition focus-visible:opacity-100 group-hover/fotos:opacity-100 disabled:hidden md:flex ${izq ? "left-3" : "right-3"}`}
            >
              <IcoFlecha izquierda={izq} className="h-4 w-4" />
            </button>
          ))}
        </>
      ) : null}
    </div>
  );
}
