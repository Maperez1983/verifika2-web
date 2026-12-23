"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { PRIVACIDAD_VERSION, TITULAR } from "@/lib/legal";

type Que = { tipo: "busqueda"; busqueda: string } | { tipo: "precio"; casas: string[] };

/** Pedir un aviso por correo, sin cuenta. Se activa al confirmarlo desde el propio correo. */
export default function Avisame({ que, boton, titulo, detalle }: { que: Que; boton: string; titulo: string; detalle: string }) {
  const [abierto, setAbierto] = useState(false);
  const [estado, setEstado] = useState<"" | "enviando" | "hecho">("");
  const [error, setError] = useState("");
  const [enviadoA, setEnviadoA] = useState("");
  const id = useId();
  const campo = useRef<HTMLInputElement>(null);
  const cabecera = useRef<HTMLHeadingElement>(null);
  const abridor = useRef<HTMLButtonElement>(null);

  // Al enviarlo desaparece el formulario: el foco va al resultado, para que se vea y se lea.
  useEffect(() => {
    if (estado === "hecho") cabecera.current?.focus();
  }, [estado]);
  const errorDelCorreo = error.startsWith("Revisa el correo");
  useEffect(() => {
    if (errorDelCorreo) campo.current?.focus();
  }, [errorDelCorreo]);

  async function envia(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const email = String(f.get("email") || "").trim();
    setEstado("enviando");
    setError("");
    try {
      const res = await fetch("/api/avisos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...que, email, acepta: f.get("acepta") === "1", privacidad: PRIVACIDAD_VERSION }),
      });
      const r = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!r?.ok) throw new Error(r?.error || "");
      setEnviadoA(email);
      setEstado("hecho");
    } catch (e) {
      setEstado("");
      // Sin red, el navegador lanza su propio error, en inglés.
      setError((!(e instanceof TypeError) && (e as Error).message) || "No hemos podido enviarlo. Inténtalo en unos minutos.");
    }
  }

  const aviso = error ? <p role="alert" id={`${id}-error`} className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{error}</p> : null;

  if (!abierto) {
    return (
      <button ref={abridor} type="button" onClick={() => setAbierto(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#0B1D33] bg-white px-5 py-2 text-sm font-semibold">
        <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7M10 20a2.2 2.2 0 0 0 4 0" /></svg>
        {boton}
      </button>
    );
  }
  return (
    <section aria-labelledby={`${id}-t`} className="w-full max-w-xl rounded-2xl border border-[color:var(--border)] bg-white p-5 text-left">
      <h2 ref={cabecera} tabIndex={-1} id={`${id}-t`} className="scroll-mt-24 outline-none text-lg font-semibold tracking-tight">{estado === "hecho" ? "Mira tu correo" : titulo}</h2>
      {estado === "hecho" ? (
        <div>
          <p className="pt-2 text-slate-700">Abre el mensaje que te llegará a <strong className="break-all">{enviadoA}</strong> y confirma el aviso: hasta entonces no está activo.</p>
          <p className="pt-2 text-sm text-slate-600">Si no lo ves, mira en la carpeta de correo no deseado. No enviamos otro si ya tenías este aviso, si lo has pedido hace menos de un día o si tienes demasiados.</p>
        </div>
      ) : (
        <form onSubmit={envia} className="grid grid-cols-[minmax(0,1fr)] gap-3 pt-2">
          <p className="text-slate-700">{detalle}</p>
          <label className="grid grid-cols-[minmax(0,1fr)] gap-1 text-sm font-medium" htmlFor={`${id}-e`}>
            Tu correo
            <input ref={campo} aria-invalid={errorDelCorreo || undefined} aria-describedby={errorDelCorreo ? `${id}-error` : undefined} id={`${id}-e`} name="email" type="email" required maxLength={254} autoComplete="email" inputMode="email" autoFocus className="h-12 w-full min-w-0 rounded-xl border border-slate-400 px-3 text-base font-normal" />
          </label>
          {errorDelCorreo ? aviso : null}
          <label className="flex items-start gap-3 text-sm leading-6">
            <input type="checkbox" name="acepta" value="1" required className="mt-0.5 h-5 w-5 shrink-0" />
            <span>He leído la <Link href="/privacidad" target="_blank" className="underline underline-offset-2">política de privacidad</Link> y acepto que {TITULAR.razonSocial} use mi correo para enviarme este aviso.</span>
          </label>
          {errorDelCorreo ? null : aviso}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={estado === "enviando"} className="h-12 flex-1 rounded-full bg-[#0B1D33] px-6 font-semibold text-white disabled:opacity-60 sm:flex-none">{estado === "enviando" ? "Enviando…" : "Avísame"}</button>
            <button type="button" onClick={() => { setAbierto(false); setError(""); setTimeout(() => abridor.current?.focus()); }} className="h-12 rounded-full px-4 font-semibold underline underline-offset-4">Ahora no</button>
          </div>
          <p className="text-sm text-slate-600">Como mucho un correo al día, y solo si hay algo nuevo. Puedes quitarlo desde cualquiera de ellos.</p>
        </form>
      )}
    </section>
  );
}
