"use client";

import Link from "next/link";
import { IcoCorazon } from "@/components/portal/Iconos";
import { useMemoria } from "@/lib/portal/memoria";

export default function BotonGuardados() {
  const n = Object.keys(useMemoria().guardados).length;
  return (
    <Link href="/guardados" aria-label={n ? `Guardados: ${n}` : "Guardados"} className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-medium hover:bg-[color:var(--surface-2)] md:px-3">
      <IcoCorazon lleno={n > 0} className={`h-5 w-5 ${n ? "text-rose-600" : ""}`} />
      {n ? <span className="tabular-nums">{n}</span> : null}
    </Link>
  );
}
