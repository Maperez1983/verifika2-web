"use client";

import { useState } from "react";
import { IcoCompartir } from "@/components/portal/Iconos";

/** Menú de compartir del móvil; en el ordenador, copia el texto. */
export async function comparte(datos: { title: string; text?: string; url: string }) {
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share(datos);
        return "";
      } catch (e) {
        // Cerrar el menú no es un error; si no se deja abrir (webview, marco), se copia.
        if ((e as Error)?.name === "AbortError") return "";
      }
    }
    await navigator.clipboard.writeText([datos.text, datos.url].filter(Boolean).join("\n"));
    return "Enlace copiado";
  } catch {
    return "No se ha podido copiar";
  }
}

export default function Compartir({
  titulo, ruta, texto, etiqueta = "Compartir", className = "",
}: {
  titulo: string; ruta: string; texto?: string; etiqueta?: string; className?: string;
}) {
  const [aviso, setAviso] = useState("");
  return (
    <button
      type="button"
      onClick={async () => {
        setAviso(await comparte({ title: titulo, text: texto, url: new URL(ruta, location.origin).toString() }));
        setTimeout(() => setAviso(""), 2500);
      }}
      className={className || "inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[color:var(--border)] bg-white px-5 text-sm font-semibold"}
    >
      <IcoCompartir />
      <span aria-live="polite">{aviso || etiqueta}</span>
    </button>
  );
}
