"use client";

import { useCallback, useEffect, useState } from "react";

/* Las fotos del anuncio, en el orden que eligió la agencia (la primera es la
 * portada). Las miniaturas no se podían abrir: el comprador veía seis cuadritos y
 * no había forma de mirar una foto en grande. */
export default function GaleriaDelAnuncio({ fotos, titulo }: { fotos: string[]; titulo: string }) {
  const [abierta, setAbierta] = useState<number | null>(null);
  const total = fotos.length;

  const cierra = useCallback(() => setAbierta(null), []);
  const mueve = useCallback(
    (paso: number) => setAbierta((actual) => (actual === null ? actual : (actual + paso + total) % total)),
    [total],
  );

  useEffect(() => {
    if (abierta === null) return;
    const teclas = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") cierra();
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

  if (total < 2) return null;
  const miniaturas = fotos.slice(1, 7);
  const quedan = total - 1 - miniaturas.length;

  return (
    <>
      <section className="mb-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6" aria-label="Fotos del inmueble">
        {miniaturas.map((foto, index) => {
          const posicion = index + 1;
          const ultima = index === miniaturas.length - 1 && quedan > 0;
          return (
            <button
              key={`${foto}-${posicion}`}
              type="button"
              onClick={() => setAbierta(posicion)}
              className="group relative aspect-[4/3] overflow-hidden rounded-3xl border border-[color:var(--border)] bg-[color:var(--surface-2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1D33]"
              aria-label={`Ver la foto ${posicion + 1} de ${total}`}
            >
              {/* Las fotos vienen del CRM, fuera del optimizador de imágenes. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={foto}
                alt={`${titulo} foto ${posicion + 1}`}
                loading="lazy"
                className="h-full w-full object-cover transition group-hover:scale-[1.03]"
              />
              {ultima ? (
                <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-sm font-semibold text-white">
                  +{quedan} fotos
                </span>
              ) : null}
            </button>
          );
        })}
      </section>

      <button
        type="button"
        onClick={() => setAbierta(0)}
        className="mb-6 -mt-3 text-sm font-medium text-[#0B1D33] underline underline-offset-4"
      >
        Ver las {total} fotos
      </button>

      {abierta !== null ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Fotos de ${titulo}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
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
            className="absolute left-3 top-1/2 h-12 w-12 -translate-y-1/2 rounded-full bg-white/15 text-2xl text-white hover:bg-white/25"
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
            className="absolute right-3 top-1/2 h-12 w-12 -translate-y-1/2 rounded-full bg-white/15 text-2xl text-white hover:bg-white/25"
            aria-label="Foto siguiente"
          >
            ›
          </button>
        </div>
      ) : null}
    </>
  );
}
