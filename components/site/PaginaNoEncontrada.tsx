import Link from "next/link";
import PublicHeader from "@/components/site/PublicHeader";
import PublicFooter from "@/components/site/PublicFooter";

/* La página que se ve cuando algo no existe. La de Next salía en negro y en inglés
 * («This page could not be found»), justo cuando alguien abre el enlace de un piso
 * que ya se ha vendido. */
export default function PaginaNoEncontrada({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)] text-[color:var(--foreground)]">
      <PublicHeader showBack backHref="/" backLabel="Inicio" />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-16">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">No encontrado</p>
        <h1 className="pt-3 text-3xl font-semibold tracking-tight">{titulo}</h1>
        <p className="pt-3 max-w-xl text-sm leading-6 text-slate-600">{texto}</p>
        <div className="flex flex-wrap gap-3 pt-8">
          <Link
            href="/inmuebles"
            className="inline-flex h-12 items-center justify-center rounded-full bg-[#0B1D33] px-5 text-sm font-semibold text-white hover:bg-[#0F2742]"
          >
            Ver inmuebles publicados
          </Link>
          <Link
            href="/"
            className="inline-flex h-12 items-center justify-center rounded-full border border-[color:var(--border)] px-5 text-sm font-semibold hover:border-slate-400"
          >
            Ir al inicio
          </Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
