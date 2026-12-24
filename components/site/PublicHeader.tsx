import Image from "next/image";
import Link from "next/link";
import BotonGuardados from "@/components/portal/BotonGuardados";
import Desplegable from "@/components/site/Desplegable";
import Volver from "@/components/site/Volver";

// Quien entra viene a mirar casas: arriba, solo eso, vender y las agencias. Lo demás
// (verificación, cómo funciona, certificación…) está en el menú del móvil y en el pie.
const principales = [
  ["portal", "/inmuebles", "Inmuebles"],
  ["discover", "/descubrir", "Descubrir"],
  ["game", "/adivina", "¿Cuánto cuesta?"],
  ["owners", "/propietarios", "Vender"],
  ["pros", "/profesionales", "Para agencias"],
] as const;

const otras = [
  ["buyer", "/compradores", "Para compradores"],
  ["verification", "/verificacion", "Qué comprobamos"],
  ["certification", "/certificacion", "Revisión ampliada"],
  ["how", "/como-funciona", "Cómo funciona"],
] as const;

const accesos = [
  ["buyerAccess", "/comprador/acceso", "Soy comprador", "Mis solicitudes y visitas"],
  ["ownerAccess", "/propietarios/acceso", "Soy propietario", "La actividad de mi inmueble"],
] as const;

type Current =
  | "home" | "saved" | "publish"
  | (typeof principales)[number][0] | (typeof otras)[number][0] | (typeof accesos)[number][0];

export default function PublicHeader({
  current, showBack, backHref = "/", backLabel = "Volver",
}: {
  current?: Current; showBack?: boolean; backHref?: string; backLabel?: string;
}) {
  return (
    <header className="sticky top-0 z-30 has-[details[open]]:z-[61] border-b border-[color:var(--border)] bg-white">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-1 px-3 sm:gap-3 sm:px-5">
        {showBack ? (
          <Volver href={backHref} etiqueta={backLabel === "Volver" ? backLabel : `Volver a ${backLabel}`} />
        ) : null}
        <Link href="/" aria-label="Verifika2, inicio" className="flex shrink-0 items-center gap-2">
          <Image src="/brand/verifika2_mark.svg" alt="" width={34} height={34} preload />
          <Image src="/brand/verifika2_wordmark_traced.svg" alt="" width={118} height={25} preload className={`h-[25px] w-auto ${showBack ? "max-[359px]:hidden" : ""}`} />
        </Link>

        <nav aria-label="Secciones" className="ml-6 hidden flex-1 items-center gap-1 text-sm lg:flex">
          {principales.map(([clave, href, texto]) => (
            <Link key={clave} href={href} aria-current={current === clave ? "page" : undefined} className={`whitespace-nowrap rounded-full px-3 py-2.5 ${current === clave ? "bg-[#fdf3d7] font-semibold" : "font-medium text-slate-700 hover:bg-[color:var(--surface-2)]"}`}>
              {texto}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <BotonGuardados />
          <Desplegable className="relative">
            <summary className="inline-flex h-11 cursor-pointer list-none items-center rounded-full border border-slate-300 px-4 text-sm font-semibold hover:bg-[color:var(--surface-2)] [&::-webkit-details-marker]:hidden">
              <span className="hidden lg:inline">Entrar</span><span className="lg:hidden">Menú</span>
            </summary>
            <div className="absolute right-0 z-30 mt-2 grid max-h-[calc(100svh-90px)] w-64 overflow-y-auto rounded-2xl border border-[color:var(--border)] bg-white p-2 text-sm shadow-xl">
              <div className="grid border-b border-[color:var(--border)] pb-2 lg:hidden">
                {[...principales, ...otras].map(([clave, href, texto]) => (
                  <Link key={clave} href={href} className="rounded-xl px-3 py-3 font-medium hover:bg-[color:var(--surface-2)]">{texto}</Link>
                ))}
              </div>
              {accesos.map(([clave, href, texto, ayuda]) => (
                <Link key={clave} href={href} className="rounded-xl px-3 py-2.5 font-medium hover:bg-[color:var(--surface-2)]">
                  {texto}<span className="block text-xs font-normal text-slate-600">{ayuda}</span>
                </Link>
              ))}
            </div>
          </Desplegable>
        </div>
      </div>
    </header>
  );
}
