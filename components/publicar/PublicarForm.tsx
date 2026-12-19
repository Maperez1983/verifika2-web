"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { PRIVACIDAD_VERSION, TITULAR } from "@/lib/legal";

const campo =
  "w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400";
const etiqueta = "grid gap-1 text-xs font-medium text-slate-600";

/* Se comprueba aquí, antes de enviar: si lo rechazaba el servidor, la página volvía
 * vacía y había que escribirlo todo otra vez. El servidor lo sigue comprobando. */
export function PublicarForm() {
  const [aviso, setAviso] = useState("");

  function onSubmit(ev: FormEvent<HTMLFormElement>) {
    const datos = new FormData(ev.currentTarget);
    const telefono = String(datos.get("telefono") || "").trim();
    const email = String(datos.get("email") || "").trim();
    if (!telefono && !email) {
      ev.preventDefault();
      setAviso("Déjanos un teléfono o un email para poder contactarte.");
      return;
    }
    setAviso("");
  }

  return (
    <form method="post" action="/api/publicar" className="pt-6 grid gap-3" onSubmit={onSubmit}>
      <input type="hidden" name="privacy_version" value={PRIVACIDAD_VERSION} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={etiqueta}>
          Nombre
          <input name="nombre" autoComplete="name" className={campo} />
        </label>
        <label className={etiqueta}>
          Teléfono
          <input name="telefono" type="tel" inputMode="tel" autoComplete="tel" className={campo} />
        </label>
      </div>
      <label className={etiqueta}>
        Email
        <input name="email" type="email" autoComplete="email" className={campo} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={etiqueta}>
          Ciudad
          <input name="ciudad" autoComplete="address-level2" className={campo} />
        </label>
        <label className={etiqueta}>
          Operación (opcional)
          <select name="operacion" className={campo} defaultValue="">
            <option value="">Sin decidir</option>
            <option value="venta">Venta</option>
            <option value="alquiler">Alquiler</option>
          </select>
        </label>
      </div>
      <label className={etiqueta}>
        Mensaje
        <textarea
          name="mensaje"
          placeholder="Tipo de inmueble, zona, lo que quieras contarnos"
          className={`min-h-[112px] resize-y ${campo}`}
        />
      </label>
      <p className="text-xs text-slate-600">
        Necesitamos al menos <span className="font-medium">teléfono o email</span>.
      </p>
      {aviso ? (
        <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {aviso}
        </p>
      ) : null}
      <label className="flex items-start gap-3 rounded-2xl bg-[color:var(--surface-2)] px-4 py-3 text-sm text-slate-700">
        <input type="checkbox" name="consent" value="1" className="mt-1" required />
        <span>
          He leído la{" "}
          <Link href="/privacidad" className="underline underline-offset-2">
            política de privacidad
          </Link>{" "}
          y acepto que {TITULAR.razonSocial} trate mis datos para gestionar esta solicitud y contactarme sobre la
          publicación.
        </span>
      </label>
      <button
        type="submit"
        className="mt-1 inline-flex h-11 items-center justify-center rounded-full bg-[#0B1D33] px-5 text-sm font-semibold text-white hover:bg-[#0F2742]"
      >
        Enviar solicitud
      </button>
      <p className="text-xs leading-5 text-slate-500">
        Te contactaremos para revisar documentación, alcance de verificación y forma de publicación.
      </p>
    </form>
  );
}
