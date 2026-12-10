"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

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
/* Lo que se teclea, mientras dura la pestaña, para devolverlo si el envío falla en el
 * servidor (la agencia no responde, el aviso de privacidad cambió...). La página de
 * error es otra petición y volvía vacía. Nunca va en la dirección: son datos personales. */
const CLAVE_DEL_BORRADOR = "v2_formulario_pendiente";

export function FormularioConAviso({
  action,
  className,
  reglas,
  recordar,
  children,
}: {
  action: string;
  className?: string;
  reglas: ReglaDelFormulario[];
  /* Identifica el formulario (p. ej. el anuncio) para no rellenar otro distinto. */
  recordar?: string;
  children: ReactNode;
}) {
  const [aviso, setAviso] = useState("");
  const formulario = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!recordar || !formulario.current) return;
    let guardado: { de?: string; campos?: Record<string, string> } | null = null;
    try {
      guardado = JSON.parse(window.sessionStorage.getItem(CLAVE_DEL_BORRADOR) || "null");
    } catch {
      guardado = null;
    }
    const parametros = new URLSearchParams(window.location.search);
    if (!parametros.get("error") || guardado?.de !== recordar) {
      // Enviado bien, u otro formulario: no se guarda más de lo necesario.
      if (parametros.get("sent")) window.sessionStorage.removeItem(CLAVE_DEL_BORRADOR);
      return;
    }
    for (const [nombre, valor] of Object.entries(guardado?.campos || {})) {
      const campo = formulario.current.elements.namedItem(nombre);
      if (campo instanceof HTMLInputElement || campo instanceof HTMLTextAreaElement || campo instanceof HTMLSelectElement) {
        if (!campo.value || campo instanceof HTMLSelectElement) campo.value = valor;
      }
    }
  }, [recordar]);

  function recuerda(form: HTMLFormElement) {
    if (!recordar) return;
    const campos: Record<string, string> = {};
    for (const elemento of Array.from(form.elements)) {
      if (!(elemento instanceof HTMLInputElement || elemento instanceof HTMLTextAreaElement || elemento instanceof HTMLSelectElement)) continue;
      if (!elemento.name || elemento.type === "hidden" || elemento.type === "checkbox" || elemento.type === "password") continue;
      if (elemento.value) campos[elemento.name] = elemento.value;
    }
    try {
      window.sessionStorage.setItem(CLAVE_DEL_BORRADOR, JSON.stringify({ de: recordar, campos }));
    } catch {
      // Sin almacenamiento (modo privado estricto): se envía igual.
    }
  }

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
    recuerda(ev.currentTarget);
  }

  return (
    <form ref={formulario} method="post" action={action} className={className} onSubmit={onSubmit}>
      {children}
      {aviso ? (
        <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {aviso}
        </p>
      ) : null}
    </form>
  );
}
