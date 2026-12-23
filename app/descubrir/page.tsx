import type { Metadata } from "next";
import BarraMovil from "@/components/portal/BarraMovil";
import Descubrir from "@/components/portal/Descubrir";
import PublicHeader from "@/components/site/PublicHeader";
import { fetchPortalListings } from "@/lib/crmPortal";
import { aTarjeta } from "@/lib/portal/tarjeta";

export const metadata: Metadata = {
  title: "Descubrir inmuebles",
  description: "Mira inmuebles uno a uno, a pantalla completa, y guarda los que te gusten.",
  alternates: { canonical: "/descubrir" },
};

export const dynamic = "force-dynamic";

export default async function DescubrirPage() {
  const listings = await fetchPortalListings({ limit: 300, galeria: true }).catch(() => []);
  return (
    <>
      <PublicHeader current="discover" />
      <Descubrir todos={listings.map(aTarjeta)} />
      <BarraMovil />
    </>
  );
}
