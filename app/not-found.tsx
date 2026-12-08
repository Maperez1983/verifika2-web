import type { Metadata } from "next";
import PaginaNoEncontrada from "@/components/site/PaginaNoEncontrada";

export const metadata: Metadata = { title: "Página no encontrada", robots: { index: false } };

export default function NotFound() {
  return (
    <PaginaNoEncontrada
      titulo="Esta página no existe"
      texto="Puede que el enlace esté mal escrito o que la página se haya movido. Desde aquí puedes ver los inmuebles publicados o volver al inicio."
    />
  );
}
