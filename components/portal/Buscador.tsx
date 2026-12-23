"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IcoLupa } from "@/components/portal/Iconos";

/** Una sola caja: se escribe como se habla y /inmuebles lo convierte en filtros. */
export default function Buscador() {
  const router = useRouter();
  const [frase, setFrase] = useState("");
  return (
    <form
      action="/inmuebles"
      method="get"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(frase.trim() ? `/inmuebles?q=${encodeURIComponent(frase.trim())}` : "/inmuebles");
      }}
      className="flex w-full max-w-2xl items-center gap-2 rounded-2xl bg-white p-2 shadow-xl"
    >
      <label className="sr-only" htmlFor="buscador">Qué casa buscas</label>
      <input
        id="buscador"
        name="q"
        value={frase}
        onChange={(e) => setFrase(e.target.value)}
        placeholder="3 habitaciones con terraza hasta 300.000"
        autoComplete="off"
        enterKeyHint="search"
        className="h-12 min-w-0 flex-1 rounded-xl px-3 text-base text-[#0B1D33] placeholder:text-slate-500"
      />
      <button type="submit" className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-[#F2C14E] px-4 font-semibold text-[#0B1D33] hover:bg-[#ffd56f]">
        <IcoLupa /> <span className="hidden sm:inline">Buscar</span><span className="sr-only sm:hidden">Buscar</span>
      </button>
    </form>
  );
}
