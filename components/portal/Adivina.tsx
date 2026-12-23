"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Carrusel from "@/components/portal/Carrusel";
import { comparte } from "@/components/portal/Compartir";
import Corazon from "@/components/portal/Corazon";
import { aBarra, deBarra, puntos } from "@/lib/portal/reto";
import { datos, euros, type Tarjeta } from "@/lib/portal/tarjeta";

const CLAVE = "v2_reto_mejor";
const SALIDA = aBarra(250000);

export default function Adivina({ casas, dia }: { casas: Tarjeta[]; dia: string }) {
  const [n, setN] = useState(0);
  const [barra, setBarra] = useState(SALIDA);
  const [dichos, setDichos] = useState<number[]>([]);
  const [mejor, setMejor] = useState<number | null>(null);
  const [aviso, setAviso] = useState("");
  const titulo = useRef<HTMLHeadingElement>(null);
  const t = casas[n];
  const resuelto = dichos.length > n;
  const fin = n >= casas.length;
  const total = dichos.reduce((s, d, i) => s + puntos(d, casas[i].precio), 0);
  const maximo = casas.length * 100;

  useEffect(() => {
    if (!fin || !casas.length) return;
    titulo.current?.focus();
    // Se guarda en tanto por ciento: no todos los días hay las mismas rondas.
    const hoyPct = Math.round((total / maximo) * 100);
    try {
      const antes = Number(localStorage.getItem(CLAVE)) || 0;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- el récord vive en localStorage
      setMejor(antes);
      if (hoyPct > antes) localStorage.setItem(CLAVE, String(hoyPct));
    } catch {}
  }, [fin, total, maximo, casas.length]);

  // Con las barras del navegador del móvil, la respuesta empujaba «Siguiente» bajo el menú.
  const siguiente = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (resuelto && !fin) siguiente.current?.scrollIntoView({ block: "nearest" }); }, [resuelto, fin]);

  if (!casas.length) {
    return (
      <main className="mx-auto max-w-lg flex-1 px-5 py-20 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">¿Cuánto cuesta?</h1>
        <p className="pt-3 text-slate-600">Ahora mismo no podemos preparar el juego. Vuelve a intentarlo en un rato o mira los inmuebles publicados.</p>
        <Link href="/inmuebles" className="mt-6 inline-flex h-12 items-center rounded-full bg-[#0B1D33] px-6 font-semibold text-white">Ver inmuebles</Link>
      </main>
    );
  }

  if (fin) {
    const pct = Math.round((total / maximo) * 100);
    const cuadros = dichos.map((d, i) => { const p = puntos(d, casas[i].precio); return p >= 80 ? "🟩" : p >= 50 ? "🟨" : "⬜"; }).join("");
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
        <h1 ref={titulo} tabIndex={-1} className="text-center text-6xl font-semibold tracking-tight outline-none">{total}<span className="text-2xl text-slate-600"> de {maximo}</span></h1>
        <p className="pt-3 text-center text-lg">
          {pct >= 80 ? "Tienes ojo de tasador." : pct >= 50 ? "Bastante cerca." : "Los precios engañan. Vuelve mañana a probar."}
          {mejor !== null && mejor > 0 && pct > mejor ? " Es tu mejor resultado." : ""}
        </p>
        <ul className="pt-8">
          {casas.map((c, i) => (
            <li key={c.id} className="flex items-center gap-3 border-t border-[color:var(--border)] py-3">
              <Link href={`/inmuebles/${c.id}`} className="min-w-0 flex-1">
                <span className="block truncate font-medium underline underline-offset-4">{c.titulo}</span>
                <span className="block text-sm text-slate-600">Dijiste {euros(dichos[i])}. Se anuncia por {euros(c.precio)}.</span>
              </Link>
              <span className="w-10 text-right font-semibold tabular-nums">{puntos(dichos[i], c.precio)}</span>
              <Corazon t={c} />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap justify-center gap-3 pt-8">
          <button
            type="button"
            onClick={async () => setAviso(await comparte({ title: "¿Cuánto cuesta?", text: `¿Cuánto cuesta? ${cuadros} ${total}/${maximo}. ¿Me superas?`, url: `${location.origin}/adivina` }))}
            className="h-12 rounded-full bg-[#F2C14E] px-6 font-semibold text-[#0B1D33]"
          >
            <span aria-live="polite">{aviso || "Retar a alguien"}</span>
          </button>
          <Link href="/descubrir" className="inline-flex h-12 items-center rounded-full border border-slate-300 bg-white px-6 font-semibold">Seguir mirando casas</Link>
        </div>
        <p className="pt-6 text-center text-sm text-slate-600">Mañana hay otra selección; alguna casa puede repetirse.</p>
      </main>
    );
  }

  const dicho = resuelto ? dichos[n] : deBarra(barra);
  const error = Math.round((Math.abs(dicho - t.precio) / t.precio) * 100);
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 pb-8 pt-5" data-dia={dia}>
      <div className="flex items-center justify-between gap-3 pb-3">
        <h1 ref={titulo} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold tracking-tight outline-none">¿Cuánto cuesta?</h1>
        <p className="text-sm font-medium tabular-nums text-slate-600">Casa {n + 1} de {casas.length} · {total} puntos</p>
      </div>
      <div className="md:grid md:grid-cols-[1.4fr_1fr] md:gap-8">
        <div className="relative h-[26svh] min-h-[140px] overflow-hidden rounded-2xl bg-slate-200 md:h-[480px]">
          <Carrusel key={t.id} fotos={t.fotos} titulo="Casa por adivinar" tipo={t.tipo} sizes="(max-width: 768px) 92vw, 600px" prioridad />
        </div>
        <div className="flex flex-col justify-center pt-4">
          <p className="font-semibold">{[t.tipoLabel, ...datos(t)].join(" · ")}</p>
          <p className="text-slate-600">{t.lugar}{t.extras.length ? ` · ${t.extras.slice(0, 3).join(", ")}` : ""}</p>

          <output htmlFor="precio" className="block pt-3 text-center text-5xl font-semibold tabular-nums tracking-tight md:text-left">{euros(dicho)}</output>
          {resuelto ? (
            <div role="status" className="pt-2 text-center md:text-left">
              <p className="text-lg">Se anuncia por <strong>{euros(t.precio)}</strong>. {error === 0 ? "Lo has clavado." : `Te has ido un ${error}\u00a0%.`}</p>
              <p className="pt-1 text-2xl font-semibold text-emerald-800">+{puntos(dicho, t.precio)} puntos</p>
              <div className="flex items-center justify-center gap-3 pt-3 md:justify-start md:pt-5">
                <button ref={siguiente} type="button" autoFocus onClick={() => { setN(n + 1); setBarra(SALIDA); titulo.current?.focus(); }} className="h-14 flex-1 scroll-mb-20 rounded-full bg-[#0B1D33] px-6 font-semibold text-white">
                  {n + 1 < casas.length ? "Siguiente casa" : "Ver mi resultado"}
                </button>
                <Corazon t={t} />
              </div>
            </div>
          ) : (
            <>
              <label htmlFor="precio" className="sr-only">Tu precio</label>
              <div className="flex items-center gap-3 pt-3">
                <Paso signo="−" etiqueta="Bajar un poco" alPulsar={() => setBarra((b) => Math.max(0, b - 5))} />
                <input id="precio" type="range" min={0} max={1000} value={barra} onChange={(e) => setBarra(Number(e.target.value))} aria-valuetext={euros(dicho)} className="v2-barra h-11 min-w-0 flex-1" />
                <Paso signo="+" etiqueta="Subir un poco" alPulsar={() => setBarra((b) => Math.min(1000, b + 5))} />
              </div>
              <button type="button" onClick={() => setDichos([...dichos, deBarra(barra)])} className="mt-4 h-14 shrink-0 rounded-full bg-[#F2C14E] px-6 font-semibold text-[#0B1D33] hover:bg-[#ffd56f]">Es mi precio</button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function Paso({ signo, etiqueta, alPulsar }: { signo: string; etiqueta: string; alPulsar: () => void }) {
  return <button type="button" aria-label={etiqueta} onClick={alPulsar} className="h-11 w-11 shrink-0 rounded-full border border-slate-300 bg-white text-xl font-semibold">{signo}</button>;
}
