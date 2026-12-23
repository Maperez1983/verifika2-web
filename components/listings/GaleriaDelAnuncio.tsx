"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Carrusel from "@/components/portal/Carrusel";
import Foto from "@/components/portal/Foto";

/* Las fotos del anuncio, en el orden que eligió la agencia (la primera es la
 * portada). En el móvil se pasan con el dedo; en el ordenador, una grande y cuatro
 * más. Todas se abren a pantalla completa. */
export default function GaleriaDelAnuncio({ fotos, titulo, tipo }: { fotos: string[]; titulo: string; tipo: string }) {
  const [abierta, setAbierta] = useState<number | null>(null);
  const total = fotos.length;

  const dialogo = useRef<HTMLDialogElement | null>(null);
  const abridor = useRef<HTMLElement | null>(null);
  const cierra = useCallback(() => {
    // Mientras el diálogo sigue abierto, lo de fuera no puede recibir el foco.
    dialogo.current?.close();
    setAbierta(null);
    abridor.current?.focus();
  }, []);
  const abre = (n: number) => {
    abridor.current = document.activeElement as HTMLElement | null;
    setAbierta(n);
  };
  const mueve = useCallback(
    (paso: number) => setAbierta((actual) => (actual === null ? actual : (actual + paso + total) % total)),
    [total],
  );

  useEffect(() => {
    if (abierta === null) return;
    const teclas = (ev: KeyboardEvent) => {
      if (ev.key === "ArrowRight") mueve(1);
      if (ev.key === "ArrowLeft") mueve(-1);
    };
    window.addEventListener("keydown", teclas);
    const desplazamiento = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", teclas);
      document.body.style.overflow = desplazamiento;
    };
  }, [abierta, cierra, mueve]);

  const lado = fotos.slice(1, 5);
  return (
    <>
      <section aria-label="Fotos del inmueble">
        <div className="relative aspect-[4/3] md:hidden">
          <Carrusel fotos={fotos} titulo={titulo} tipo={tipo} sizes="100vw" prioridad alPulsar={abre} />
          {total ? <button type="button" onClick={() => abre(0)} className="absolute bottom-3 right-3 z-10 h-11 rounded-full bg-black/60 px-4 text-sm font-semibold text-white">Ampliar</button> : null}
        </div>
        <div className={`relative hidden h-[460px] gap-2 overflow-hidden rounded-3xl md:grid ${lado.length ? "grid-cols-[2fr_1fr]" : ""} ${lado.length > 2 ? "lg:grid-cols-[2fr_1fr_1fr]" : ""}`}>
          <Miniatura n={0} fotos={fotos} titulo={titulo} tipo={tipo} abre={abre} grande />
          {[lado.slice(0, 2), lado.slice(2, 4)].map((columna, c) =>
            columna.length ? (
              <div key={c} className={`grid gap-2 ${columna.length > 1 ? "grid-rows-2" : ""} ${c ? "hidden lg:grid" : ""}`}>
                {columna.map((foto, k) => <Miniatura key={foto} n={1 + c * 2 + k} fotos={fotos} titulo={titulo} tipo={tipo} abre={abre} />)}
              </div>
            ) : null,
          )}
          {total > 1 ? (
            <button type="button" onClick={() => abre(0)} className="absolute bottom-4 right-4 h-11 rounded-full bg-white px-5 text-sm font-semibold text-[#0B1D33] shadow-lg">
              Ver las {total} fotos
            </button>
          ) : null}
        </div>
      </section>

      {abierta !== null ? (
        <dialog
          // showModal deja el resto de la página fuera del alcance del tabulador.
          ref={(d) => { dialogo.current = d; if (d && !d.open) d.showModal(); }}
          onCancel={(ev) => { ev.preventDefault(); cierra(); }}
          aria-label={`Fotos de ${titulo}`}
          className="fixed inset-0 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-black/90 p-4"
          onClick={cierra}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={fotos[abierta]}
            alt={`${titulo} foto ${abierta + 1}`}
            className="max-h-[85vh] max-w-full rounded-2xl object-contain"
            onClick={(ev) => ev.stopPropagation()}
          />
          <p className="absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-sm text-white">
            {abierta + 1} / {total}
          </p>
          <button
            type="button"
            autoFocus
            onClick={cierra}
            className="absolute top-4 right-4 h-11 w-11 rounded-full bg-white/15 text-xl text-white hover:bg-white/25"
            aria-label="Cerrar"
          >
            ×
          </button>
          <button
            type="button"
            onClick={(ev) => {
              ev.stopPropagation();
              mueve(-1);
            }}
            className="absolute left-3 top-1/2 h-12 w-12 -translate-y-1/2 rounded-full bg-black/60 text-2xl text-white hover:bg-black/80"
            aria-label="Foto anterior"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={(ev) => {
              ev.stopPropagation();
              mueve(1);
            }}
            className="absolute right-3 top-1/2 h-12 w-12 -translate-y-1/2 rounded-full bg-black/60 text-2xl text-white hover:bg-black/80"
            aria-label="Foto siguiente"
          >
            ›
          </button>
        </dialog>
      ) : null}
    </>
  );
}

function Miniatura({ n, fotos, titulo, tipo, abre, grande = false }: {
  n: number; fotos: string[]; titulo: string; tipo: string; abre: (n: number) => void; grande?: boolean;
}) {
  if (!fotos.length) return <div className="relative"><Foto alt="" sizes="60vw" tipo={tipo} /></div>;
  return (
    <button type="button" onClick={() => abre(n)} aria-label={`Ver la foto ${n + 1} de ${fotos.length}`} className="relative overflow-hidden bg-slate-200">
      <Foto src={fotos[n]} alt={`${titulo}, foto ${n + 1}`} sizes={grande ? "(max-width: 1280px) 62vw, 700px" : "(max-width: 1280px) 30vw, 340px"} prioridad={grande} tipo={tipo} className="transition duration-500 hover:scale-[1.03]" />
    </button>
  );
}
