"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import Carrusel from "@/components/portal/Carrusel";
import Compartir from "@/components/portal/Compartir";
import { IcoCorazon, IcoEquis, IcoFlecha } from "@/components/portal/Iconos";
import { paraTi } from "@/lib/portal/buscar";
import { descarta, guarda, olvida, recupera, recuperaDescartados, useMemoria } from "@/lib/portal/memoria";
import { datos, euros, type Tarjeta } from "@/lib/portal/tarjeta";

/**
 * Una casa por pantalla. Se pasa hacia abajo y las fotos, de lado.
 * Tiene final a propósito: cuando no quedan casas lo dice, no da vueltas.
 */
export default function Descubrir({ todos }: { todos: Tarjeta[] }) {
  const m = useMemoria();
  const pista = useRef<HTMLDivElement>(null);
  const [actual, setActual] = useState(0);
  const [quitada, setQuitada] = useState<{ t: Tarjeta; n: number; guardada: boolean } | null>(null);
  // El orden se decide al entrar (y al recuperar descartados). Si cambiara con cada
  // corazón, la casa que se está mirando saltaría de sitio.
  const [tanda, setTanda] = useState(0);
  const [cola, setCola] = useState<Array<{ t: Tarjeta; porque: Tarjeta | null }> | null>(null);
  useEffect(() => {
    const crudo = (() => {
      try {
        return JSON.parse(localStorage.getItem("v2_guardados") || "{}");
      } catch {
        return {};
      }
    })();
    const conFoto = todos.filter((t) => t.fotos.length);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- depende de localStorage: solo se sabe en el navegador
    setCola(paraTi(conFoto, Object.keys(crudo?.guardados || {}), crudo?.descartados || []).map(({ t, porque }) => ({ t, porque })));
  }, [todos, tanda]);

  const guardadosHoy = useMemo(() => (cola || []).filter(({ t }) => m.guardados[t.id]).length, [cola, m]);

  const ve = (n: number) => {
    const el = pista.current;
    const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollTo({ top: el.clientHeight * n, behavior: quieto ? "auto" : "smooth" });
  };

  /** Pasa a otra casa y lleva allí el foco, para quien va con teclado o lector. */
  const pasa = (n: number) => {
    ve(n);
    (pista.current?.querySelectorAll<HTMLElement>("[data-paso]")[n])?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!quitada) return;
    const reloj = setTimeout(() => setQuitada(null), 5000);
    return () => clearTimeout(reloj);
  }, [quitada]);

  useEffect(() => {
    const teclas = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") { e.preventDefault(); ve(actual + 1); }
      if (e.key === "ArrowUp") { e.preventDefault(); ve(actual - 1); }
    };
    window.addEventListener("keydown", teclas);
    return () => window.removeEventListener("keydown", teclas);
  }, [actual]);

  return (
    <main
      ref={pista}
      aria-label="Inmuebles, uno a uno"
      className="v2-pista v2-alto-descubrir snap-y snap-mandatory overflow-y-auto overscroll-contain bg-[#0B1D33] text-white"
      onScroll={(e) => setActual(Math.round(e.currentTarget.scrollTop / Math.max(1, e.currentTarget.clientHeight)))}
    >
      <div role="status" className="pointer-events-none fixed inset-x-0 top-20 z-20 flex justify-center">
        {quitada ? (
          <p className="pointer-events-auto flex h-11 items-center gap-1 rounded-full bg-white pl-4 text-sm font-medium text-[#0B1D33] shadow-lg">
            Descartado
            <button type="button" onClick={() => { recupera(quitada.t.id); if (quitada.guardada) guarda(quitada.t); pasa(quitada.n); setQuitada(null); }} className="h-11 px-4 font-semibold underline underline-offset-4">Deshacer</button>
          </p>
        ) : null}
      </div>
      <h1 className="sr-only">Descubrir inmuebles</h1>
      {(cola || []).map(({ t, porque }, n) => {
        const puesto = Boolean(m.guardados[t.id]);
        return (
          <article key={t.id} data-paso tabIndex={-1} aria-label={t.titulo} className="relative outline-none h-full snap-start snap-always overflow-hidden md:flex md:items-center md:justify-center md:gap-10 md:px-10">
            {Math.abs(n - actual) <= 2 ? (
              <>
                <div className="absolute inset-0 md:relative md:inset-auto md:h-[86%] md:flex-1 md:max-w-[980px] md:overflow-hidden md:rounded-3xl">
                  <Carrusel fotos={t.fotos} titulo={t.titulo} tipo={t.tipo} sizes="(max-width: 768px) 100vw, 980px" prioridad={n === 0} />
                </div>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-5 pb-5 pt-28 md:static md:w-[320px] md:shrink-0 md:bg-none md:p-0">
                  {porque ? <p className="pb-2 text-sm font-medium text-[#F2C14E]">Se parece a una que guardaste</p> : null}
                  {t.bajada ? <p className="mb-2 w-fit rounded-full bg-emerald-700 px-3 py-1 text-xs font-semibold">Ha bajado {euros(t.bajada)}</p> : null}
                  <p className="text-4xl font-semibold tracking-tight">{t.precioLabel}</p>
                  <p className="pt-1 text-base font-medium">{[t.tipoLabel, ...datos(t)].join(" · ")}</p>
                  <p className="pt-0.5 text-base text-white/85">{t.lugar}</p>
                  {t.extras.length ? <p className="line-clamp-1 pt-1 text-sm text-white/75">{t.extras.join(" · ")}</p> : null}
                  <div className="pointer-events-auto flex items-center gap-2 pt-4 md:flex-wrap md:gap-3 md:pt-7">
                    <button type="button" aria-label={`No me interesa: ${t.titulo}`} onClick={() => { descarta(t.id); if (puesto) olvida(t.id); setQuitada({ t, n, guardada: puesto }); pasa(n + 1); }} className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/15 backdrop-blur transition active:scale-90 hover:bg-white/25">
                      <IcoEquis className="h-6 w-6" />
                    </button>
                    <button type="button" aria-pressed={puesto} aria-label={`Guardar: ${t.titulo}`} onClick={() => (puesto ? olvida(t.id) : guarda(t))} className={`inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full transition active:scale-90 ${puesto ? "bg-rose-600" : "bg-white/15 backdrop-blur hover:bg-white/25"}`}>
                      <IcoCorazon lleno={puesto} className={`h-6 w-6 ${puesto ? "v2-late" : ""}`} />
                    </button>
                    <Compartir titulo={t.titulo} texto={`${t.titulo} · ${t.precioLabel}`} ruta={`/inmuebles/${t.id}`} etiqueta="" className="inline-flex h-14 min-w-14 shrink-0 items-center justify-center gap-1 rounded-full bg-white/15 px-4 text-sm backdrop-blur hover:bg-white/25" />
                    <Link href={`/inmuebles/${t.id}`} className="inline-flex h-14 flex-1 items-center justify-center rounded-full bg-[#F2C14E] px-5 font-semibold text-[#0B1D33] hover:bg-[#ffd56f] md:w-full md:flex-none">
                      Ver la casa
                    </Link>
                    <button type="button" onClick={() => ve(n + 1)} className="hidden h-12 w-full items-center justify-center gap-2 font-semibold text-white/85 hover:text-white md:inline-flex">
                      Siguiente <IcoFlecha className="h-4 w-4 rotate-90" />
                    </button>
                  </div>
                  {n === 0 ? <p className="pt-3 text-center text-sm text-white/80 md:hidden">Desliza hacia arriba para ver la siguiente</p> : null}
                </div>
              </>
            ) : null}
          </article>
        );
      })}
      {cola ? (
        <section data-paso tabIndex={-1} className="flex h-full outline-none snap-start flex-col items-center justify-center px-6 text-center">
          <h2 className="text-3xl font-semibold tracking-tight">{todos.length ? "Ya lo has visto todo" : "Ahora mismo no podemos enseñarte nada"}</h2>
          <p className="max-w-sm pt-3 text-white/80">
            {guardadosHoy ? `Te llevas ${guardadosHoy === 1 ? "una guardada" : `${guardadosHoy} guardadas`}. ` : ""}
            {todos.length ? "Vuelve otro día: lo nuevo que se publique también aparecerá aquí." : "Vuelve a intentarlo en unos minutos."}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-7">
            {Object.keys(m.guardados).length ? <Link href="/guardados" className="inline-flex h-12 items-center rounded-full bg-[#F2C14E] px-6 font-semibold text-[#0B1D33]">Ver mis guardados</Link> : null}
            <Link href="/adivina" className="inline-flex h-12 items-center rounded-full bg-white/15 px-6 font-semibold">Jugar a ¿Cuánto cuesta?</Link>
            {m.descartados.length ? (
              <button type="button" onClick={() => { recuperaDescartados(); setTanda((x) => x + 1); pista.current?.scrollTo({ top: 0 }); }} className="h-12 px-3 font-semibold underline underline-offset-4">
                Recuperar las descartadas
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
    </main>
  );
}
