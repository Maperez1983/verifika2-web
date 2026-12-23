"use client";

import Image from "next/image";
import { useState } from "react";
import { propertyTypeLabel } from "@/lib/listings";
import { fotoAMedida } from "@/lib/portal/foto";

/**
 * Foto de un anuncio, al tamaño del hueco. Si la reducida falla, prueba con la
 * original; y si tampoco, lo dice en vez de dejar un hueco roto.
 */
export default function Foto({
  src, alt, sizes, prioridad = false, tipo, className = "",
}: {
  src?: string; alt: string; sizes: string; prioridad?: boolean; tipo?: string; className?: string;
}) {
  const [fallos, setFallos] = useState(0);
  if (!src || fallos > 1) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-slate-200 to-slate-300 p-6 text-center text-sm font-medium text-slate-600">
        {tipo ? `${propertyTypeLabel(tipo)} · ` : ""}{src ? "No se ha podido cargar la foto" : "Sin fotos todavía"}
      </div>
    );
  }
  return (
    <Image
      key={fallos}
      src={src}
      loader={fotoAMedida}
      alt={alt}
      fill
      sizes={sizes}
      preload={prioridad}
      unoptimized={fallos === 1}
      onError={() => setFallos((n) => n + 1)}
      draggable={false}
      className={`object-cover ${className}`}
    />
  );
}
