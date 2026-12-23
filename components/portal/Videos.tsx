"use client";

import { useEffect, useRef, useState } from "react";
import type { Video } from "@/lib/portal/video";

/**
 * Vídeo y visita virtual. El reproductor es de otra empresa: no se carga nada suyo hasta
 * que la persona lo pide.
 */
export default function Videos({ videos }: { videos: Video[] }) {
  return (
    <section className="pt-10">
      <h2 className="text-xl font-semibold tracking-tight">{videos.length > 1 ? "Vídeo y visita virtual" : videos[0].titulo}</h2>
      <div className="grid gap-4 pt-3">
        {videos.map((v) => <Reproductor key={v.titulo} v={v} conTitulo={videos.length > 1} />)}
      </div>
    </section>
  );
}

function Reproductor({ v, conTitulo }: { v: Video; conTitulo: boolean }) {
  const [visto, setVisto] = useState(false);
  const marco = useRef<HTMLIFrameElement>(null);
  // Al pulsar desaparece el botón: el foco pasa al reproductor, no se pierde.
  useEffect(() => { if (visto) marco.current?.focus(); }, [visto]);
  if (!v.marco) {
    return (
      <p><a href={v.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Abrir {v.titulo.toLowerCase()} en {v.de}</a></p>
    );
  }
  return (
    <div>
      {conTitulo ? <h3 className="pb-2 font-semibold">{v.titulo}</h3> : null}
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-[#0B1D33] text-white">
        {visto ? (
          <iframe
            ref={marco}
            src={v.marco}
            title={v.titulo}
            allow="autoplay; fullscreen; xr-spatial-tracking; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            className="absolute inset-0 h-full w-full border-0"
          />
        ) : (
          <button type="button" onClick={() => setVisto(true)} className="absolute inset-0 flex h-full w-full flex-col items-center justify-center gap-3 rounded-2xl p-4 focus-visible:outline-3 focus-visible:-outline-offset-6 focus-visible:outline-[#F2C14E]">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#F2C14E] text-[#0B1D33]">
              <svg viewBox="0 0 24 24" className="ml-1 h-8 w-8" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" /></svg>
            </span>
            <span className="text-lg font-semibold">Ver {v.titulo.toLowerCase()}</span>
          </button>
        )}
      </div>
      <p className="pt-2 text-sm text-slate-600">Se ve desde {v.de}. Al abrirlo, {v.de} recibe tu dirección IP y puede usar sus propias cookies.</p>
    </div>
  );
}
