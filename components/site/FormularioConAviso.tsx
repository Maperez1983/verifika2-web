"use client";

import { useState, type FormEvent, type ReactNode } from "react";

export type ReglaDelFormulario = {
  /* Basta con que uno de estos campos tenga algo. */
  campos: string[];
  mensaje: string;
  /* Solo se aplica si alguno de estos campos tiene uno de esos valores. */
  cuando?: Array<{ campo: string; valores: string[] }>;
};

/* Un formulario normal (POST al servidor) que antes de enviarse comprueba lo mismo
 * que el servidor. Si lo rechazaba el servidor, la página volvía vacía y había que
 * escribirlo todo otra vez. El servidor lo sigue comprobando igual. */
export function FormularioConAviso({
  action,
  className,
  reglas,
  children,
}: {
  action: string;
  className?: string;
  reglas: ReglaDelFormulario[];
  children: ReactNode;
}) {
  const [aviso, setAviso] = useState("");

  function onSubmit(ev: FormEvent<HTMLFormElement>) {
    const datos = new FormData(ev.currentTarget);
    const valor = (campo: string) => String(datos.get(campo) || "").trim();
    for (const regla of reglas) {
      const aplica = !regla.cuando || regla.cuando.some((c) => c.valores.includes(valor(c.campo)));
      if (aplica && !regla.campos.some((campo) => valor(campo))) {
        ev.preventDefault();
        setAviso(regla.mensaje);
        return;
      }
    }
    setAviso("");
  }

  return (
    <form method="post" action={action} className={className} onSubmit={onSubmit}>
      {children}
      {aviso ? (
        <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {aviso}
        </p>
      ) : null}
    </form>
  );
}
