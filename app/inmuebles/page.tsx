import type { Metadata } from "next";
import AsistenteDelCrm from "@/components/chat/AsistenteDelCrm";
import ChatWidget from "@/components/chat/ChatWidget";
import BarraMovil from "@/components/portal/BarraMovil";
import Explorador from "@/components/portal/Explorador";
import PublicFooter from "@/components/site/PublicFooter";
import PublicHeader from "@/components/site/PublicHeader";
import { crmPublicOrigin, fetchPortalListings, houseChatSiteKey } from "@/lib/crmPortal";
import { PROPERTY_TYPES } from "@/lib/listings";
import { entiende, SIN_FILTROS, type Filtros } from "@/lib/portal/buscar";
import { aTarjeta } from "@/lib/portal/tarjeta";

export const metadata: Metadata = {
  title: "Inmuebles",
  description: "Pisos, casas y otros inmuebles en venta y alquiler. Cada anuncio enseña qué está comprobado y qué falta.",
  alternates: { canonical: "/inmuebles" },
};

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const texto = (v: string | string[] | undefined) => String((Array.isArray(v) ? v[0] : v) ?? "").trim().slice(0, 200);
const numero = (v: string | string[] | undefined) => Math.max(0, Number(texto(v)) || 0);

/** `q` es una frase libre; el resto, filtros ya puestos (`ciudad` viene de enlaces antiguos). */
function filtrosDe(p: Record<string, string | string[] | undefined>): Filtros {
  const operacion = texto(p.operacion);
  const tipo = texto(p.tipo).toLowerCase();
  const orden = texto(p.orden);
  const puestos: Partial<Filtros> = {
    ...(texto(p.texto) || texto(p.ciudad) ? { texto: texto(p.texto) || texto(p.ciudad) } : {}),
    ...(operacion === "venta" || operacion === "alquiler" ? { operacion } : {}),
    ...(PROPERTY_TYPES.some(([v]) => v === tipo) ? { tipo } : {}),
    ...(numero(p.hasta) ? { precioMax: numero(p.hasta) } : {}),
    ...(numero(p.hab) ? { habitaciones: numero(p.hab) } : {}),
    ...(texto(p.con) ? { extras: texto(p.con).split(",").filter(Boolean) } : {}),
    ...(orden === "precio_asc" || orden === "precio_desc" ? { orden } : {}),
  };
  return { ...SIN_FILTROS, ...(texto(p.q) ? entiende(texto(p.q)) : {}), ...puestos };
}

export default async function ListingsPage({ searchParams }: PageProps) {
  const inicial = filtrosDe((await searchParams) || {});
  const listings = await fetchPortalListings({ limit: 300, galeria: true }).catch(() => []);
  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)]">
      <PublicHeader current="portal" />
      {/* La clave vuelve a montar el buscador si se llega aquí con otra búsqueda. */}
      <Explorador key={JSON.stringify(inicial)} todos={listings.map(aTarjeta)} inicial={inicial} />
      <PublicFooter />
      <AsistenteDelCrm crmOrigin={crmPublicOrigin()} siteKey={houseChatSiteKey()}>
        <ChatWidget scope="landing" defaultPersona="comprador" />
      </AsistenteDelCrm>
      <BarraMovil />
    </div>
  );
}
