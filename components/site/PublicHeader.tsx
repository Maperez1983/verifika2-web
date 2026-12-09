import Link from "next/link";
import BrandMark from "@/components/site/BrandMark";

const links = {
  portal: "/inmuebles",
  verification: "/verificacion",
  certification: "/certificacion",
  how: "/como-funciona",
  owners: "/propietarios",
  buyer: "/compradores",
  pros: "/profesionales",
  publish: "/publicar",
  buyerAccess: "/comprador/acceso",
  ownerAccess: "/propietarios/acceso",
};

export default function PublicHeader({
  current,
  showBack,
  backHref = "/",
  backLabel = "Volver",
}: {
  current?: keyof typeof links;
  showBack?: boolean;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <header className="border-b border-[color:var(--border)] bg-[color:var(--surface)]/85 backdrop-blur">
      <div className="mx-auto w-full max-w-7xl px-6 py-4">
        {showBack ? (
          <div className="pb-4">
            <Link href={backHref} className="text-sm font-medium text-slate-600 hover:text-[color:var(--foreground)]">
              ← {backLabel}
            </Link>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-4">
          <BrandMark />

          <nav className="hidden items-center gap-5 text-sm text-zinc-700 md:flex">
            <Link className={navCls(current === "portal")} href={links.portal}>
              Inmuebles
            </Link>
            <Link className={navCls(current === "verification")} href={links.verification}>
              Verificación
            </Link>
            <Link className={navCls(current === "certification")} href={links.certification}>
              Premium
            </Link>
            <Link className={navCls(current === "how")} href={links.how}>
              Cómo funciona
            </Link>
            <Link className={navCls(current === "owners")} href={links.owners}>
              Propietarios
            </Link>
            <Link className={navCls(current === "buyer")} href={links.buyer}>
              Comprador
            </Link>
            <Link className={navCls(current === "pros")} href={links.pros}>
              Profesionales
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href={links.publish}
              className="hidden h-10 items-center justify-center whitespace-nowrap rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-4 text-sm font-medium text-[color:var(--foreground)] hover:bg-[color:var(--surface-2)] md:inline-flex"
            >
              Portal inmobiliario
            </Link>
            {/* «Entrar» llevaba siempre al área de comprador: el propietario no tenía
                por dónde llegar a la suya. Un desplegable sin JavaScript con las dos. */}
            <details className="relative">
              <summary className="inline-flex h-10 cursor-pointer list-none items-center justify-center rounded-full bg-[#0B1D33] px-4 text-sm font-medium text-white shadow-sm hover:bg-[#0F2742] [&::-webkit-details-marker]:hidden">
                Entrar
              </summary>
              <div className="absolute right-0 z-30 mt-2 grid w-56 gap-1 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-2 text-sm shadow-lg">
                <Link className="rounded-xl px-3 py-2 hover:bg-[color:var(--surface-2)]" href={links.buyerAccess}>
                  Soy comprador
                  <span className="block text-xs text-slate-500">Mis solicitudes y visitas</span>
                </Link>
                <Link className="rounded-xl px-3 py-2 hover:bg-[color:var(--surface-2)]" href={links.ownerAccess}>
                  Soy propietario
                  <span className="block text-xs text-slate-500">La actividad de mi inmueble</span>
                </Link>
              </div>
            </details>
          </div>
        </div>

        <details className="group mt-4 rounded-3xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4 md:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="text-base leading-none">☰</span>
              Menú
            </span>
            <span aria-hidden="true" className="text-xs text-slate-500 group-open:hidden">Abrir</span>
            <span aria-hidden="true" className="hidden text-xs text-slate-500 group-open:inline">Cerrar</span>
          </summary>
          <div className="pt-4 grid gap-3 text-sm text-slate-700">
            <Link className="hover:underline" href={links.portal}>
              Inmuebles
            </Link>
            <Link className="hover:underline" href={links.verification}>
              Verificación
            </Link>
            <Link className="hover:underline" href={links.certification}>
              Premium
            </Link>
            <Link className="hover:underline" href={links.how}>
              Cómo funciona
            </Link>
            <Link className="hover:underline" href={links.owners}>
              Propietarios
            </Link>
            <Link className="hover:underline" href={links.buyer}>
              Comprador
            </Link>
            <Link className="hover:underline" href={links.pros}>
              Profesionales
            </Link>
            <Link className="hover:underline" href={links.publish}>
              Portal inmobiliario
            </Link>
            <Link className="hover:underline" href={links.buyerAccess}>
              Entrar como comprador
            </Link>
            <Link className="hover:underline" href={links.ownerAccess}>
              Entrar como propietario
            </Link>
          </div>
        </details>
      </div>
    </header>
  );
}

function navCls(active: boolean) {
  return active ? "text-zinc-950 font-semibold" : "hover:text-zinc-950";
}
