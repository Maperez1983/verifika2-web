import type { Metadata } from "next";
import BarraMovil from "@/components/portal/BarraMovil";
import Descubrir from "@/components/portal/Descubrir";
import PublicHeader from "@/components/site/PublicHeader";
import { fetchPortalListings } from "@/lib/crmPortal";
import { aTarjeta } from "@/lib/portal/tarjeta";

export const metadata: Metadata = {
  title: "Descubrir casas",
  description: "Mira casas una a una, a pantalla completa, y guarda las que te gusten.",
  alternates: { canonical: "/descubrir" },
};

export const dynamic = "force-dynamic";

export default async function DescubrirPage() {
  const listings = await fetchPortalListings({ limit: 120, galeria: true }).catch(() => []);
  return (
    <>
      <PublicHeader current="discover" />
      <Descubrir todos={listings.map(aTarjeta)} />
      <BarraMovil />
    </>
  );
}
