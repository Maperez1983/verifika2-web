import type { Metadata } from "next";
import AsistenteDelCrm from "@/components/chat/AsistenteDelCrm";
import ChatWidget from "@/components/chat/ChatWidget";
import BarraMovil from "@/components/portal/BarraMovil";
import Explorador from "@/components/portal/Explorador";
import PublicFooter from "@/components/site/PublicFooter";
import PublicHeader from "@/components/site/PublicHeader";
import { crmPublicOrigin, fetchPortalListings, houseChatSiteKey } from "@/lib/crmPortal";
import { hayCorreo } from "@/lib/avisos/correo";
import { aTarjeta } from "@/lib/portal/tarjeta";

export const metadata: Metadata = {
  title: "Inmuebles",
  description: "Pisos, casas y otros inmuebles en venta y alquiler. Cada anuncio enseña qué está comprobado y qué falta.",
  alternates: { canonical: "/inmuebles" },
};

// Los filtros los lee Explorador de la dirección.
export const dynamic = "force-dynamic";

export default async function ListingsPage() {
  const listings = await fetchPortalListings({ limit: 300, galeria: true }).catch(() => []);
  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)]">
      <PublicHeader current="portal" />
      <Explorador todos={listings.map(aTarjeta)} avisos={hayCorreo()} />
      <PublicFooter />
      <AsistenteDelCrm crmOrigin={crmPublicOrigin()} siteKey={houseChatSiteKey()}>
        <ChatWidget scope="landing" defaultPersona="comprador" />
      </AsistenteDelCrm>
      <BarraMovil />
    </div>
  );
}
