"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IcoCasa, IcoCorazon, IcoFotos, IcoLupa } from "@/components/portal/Iconos";
import { useMemoria } from "@/lib/portal/memoria";

/** Los cuatro sitios a los que se vuelve, siempre bajo el pulgar. */
export default function BarraMovil() {
  const ruta = usePathname();
  const n = Object.keys(useMemoria().guardados).length;
  const sitios = [
    ["/", "Inicio", <IcoCasa key="i" />],
    ["/inmuebles", "Buscar", <IcoLupa key="i" />],
    ["/descubrir", "Descubrir", <IcoFotos key="i" />],
    ["/guardados", "Guardados", <IcoCorazon key="i" lleno={n > 0} />],
  ] as const;
  return (
    <nav aria-label="Principal" className="v2-barra-movil fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-[color:var(--border)] bg-white md:hidden">
      {sitios.map(([href, texto, icono]) => (
        <Link key={href} href={href} aria-current={ruta === href ? "page" : undefined} className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${ruta === href ? "text-[#0B1D33]" : "text-slate-600"}`}>
          <span className={ruta === href ? "rounded-full bg-[#fdf3d7] px-3.5" : ""}>{icono}</span>
          {texto}
          {href === "/guardados" && n ? <span className="absolute left-1/2 top-1 ml-1.5 min-w-4 rounded-full bg-rose-600 px-1 text-center text-[10px] font-semibold leading-4 text-white">{n}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
