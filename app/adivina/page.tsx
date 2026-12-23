import type { Metadata } from "next";
import BarraMovil from "@/components/portal/BarraMovil";
import Adivina from "@/components/portal/Adivina";
import PublicHeader from "@/components/site/PublicHeader";
import { fetchPortalListings } from "@/lib/crmPortal";
import { hoy, retoDelDia } from "@/lib/portal/reto";
import { aTarjeta } from "@/lib/portal/tarjeta";

export const metadata: Metadata = {
  title: "¿Cuánto cuesta?",
  description: "Mira las fotos de casas en venta de verdad, di su precio y comprueba cuánto te acercas.",
  alternates: { canonical: "/adivina" },
};
export const dynamic = "force-dynamic";

export default async function AdivinaPage() {
  const listings = await fetchPortalListings({ limit: 300, galeria: true }).catch(() => []);
  const dia = hoy();
  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)]">
      <PublicHeader current="game" />
      <Adivina casas={retoDelDia(listings.map(aTarjeta), dia)} dia={dia} />
      <BarraMovil />
    </div>
  );
}
