"use client";

import Link from "next/link";
import { IcoCorazon } from "@/components/portal/Iconos";
import { useMemoria } from "@/lib/portal/memoria";

export default function BotonGuardados() {
  const n = Object.keys(useMemoria().guardados).length;
  return (
    <Link href="/guardados" aria-label={n ? `Guardados: ${n}` : "Guardados"} className="hidden h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-[color:var(--surface-2)] md:inline-flex">
      <IcoCorazon lleno={n > 0} className={`h-5 w-5 ${n ? "text-rose-600" : ""}`} />
      {n ? <span className="tabular-nums">{n}</span> : null}
    </Link>
  );
}
