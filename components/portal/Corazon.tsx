"use client";

import { IcoCorazon } from "@/components/portal/Iconos";
import { guarda, olvida, useMemoria } from "@/lib/portal/memoria";
import type { Tarjeta } from "@/lib/portal/tarjeta";

export default function Corazon({ t, conTexto = false }: { t: Tarjeta; conTexto?: boolean }) {
  const puesto = Boolean(useMemoria().guardados[t.id]);
  return (
    <button
      type="button"
      aria-pressed={puesto}
      aria-label={conTexto ? undefined : `Guardar: ${t.titulo}`}
      onClick={() => (puesto ? olvida(t.id) : guarda(t))}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-full bg-white/95 shadow-sm transition active:scale-90 ${
        conTexto ? "border border-[color:var(--border)] px-5 text-sm font-semibold" : "w-11"
      } ${puesto ? "text-rose-600" : "text-[#0B1D33] hover:text-rose-600"}`}
    >
      <IcoCorazon lleno={puesto} className={`h-5 w-5 ${puesto ? "v2-late" : ""}`} />
      {conTexto ? (puesto ? "Guardado" : "Guardar") : null}
    </button>
  );
}
