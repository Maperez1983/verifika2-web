import type { ReactNode } from "react";
import Link from "next/link";
import PublicHeader from "@/components/site/PublicHeader";
import PublicFooter from "@/components/site/PublicFooter";
import { ACTUALIZADO, titularCompleto } from "@/lib/legal";

export default function LegalPage({ title, actualizado = ACTUALIZADO, children }: { title: string; actualizado?: string; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)] text-[color:var(--foreground)]">
      <PublicHeader showBack backHref="/" backLabel="Inicio" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="pt-2 text-xs text-slate-500">Última actualización: {actualizado}</p>
        {!titularCompleto() ? (
          <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Faltan datos identificativos del titular. Se publicarán aquí en cuanto estén completos.
          </p>
        ) : null}
        <div className="legal-text mt-8 grid gap-6 text-sm leading-7 text-slate-700">{children}</div>
        <nav className="mt-10 flex flex-wrap gap-4 border-t border-[color:var(--border)] pt-6 text-sm">
          <Link className="hover:underline" href="/aviso-legal">Aviso legal</Link>
          <Link className="hover:underline" href="/privacidad">Privacidad</Link>
          <Link className="hover:underline" href="/cookies">Cookies</Link>
        </nav>
      </main>
      <PublicFooter />
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h2 className="text-base font-semibold text-[color:var(--foreground)]">{title}</h2>
      {children}
    </section>
  );
}
