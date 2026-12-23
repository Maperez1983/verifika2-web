"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Un <details> que se cierra al tocar fuera, con Escape y al elegir un enlace. */
export default function Desplegable({ children, className }: { children: ReactNode; className?: string }) {
  const caja = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const cierra = () => caja.current?.removeAttribute("open");
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) cierra(); };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !caja.current?.open) return;
      cierra();
      caja.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, []);
  return (
    <details ref={caja} className={className} onClick={(e) => { if ((e.target as HTMLElement).closest("a")) caja.current?.removeAttribute("open"); }}>
      {children}
    </details>
  );
}
