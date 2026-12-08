"use client";

import Link from "next/link";

/* Si una página falla al cargar, que se diga en castellano y se pueda reintentar. */
export default function ErrorDeLaPagina({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-16">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Error</p>
      <h1 className="pt-3 text-3xl font-semibold tracking-tight">No se ha podido cargar esta página</h1>
      <p className="pt-3 max-w-xl text-sm leading-6 text-slate-600">
        Ha fallado algo por nuestra parte. Vuelve a intentarlo en un momento; si sigue igual, prueba desde el inicio.
      </p>
      <div className="flex flex-wrap gap-3 pt-8">
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex h-12 items-center justify-center rounded-full bg-[#0B1D33] px-5 text-sm font-semibold text-white hover:bg-[#0F2742]"
        >
          Reintentar
        </button>
        <Link
          href="/"
          className="inline-flex h-12 items-center justify-center rounded-full border border-[color:var(--border)] px-5 text-sm font-semibold hover:border-slate-400"
        >
          Ir al inicio
        </Link>
      </div>
    </main>
  );
}
