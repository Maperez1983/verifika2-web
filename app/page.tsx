import type { Metadata } from "next";
import AsistenteDelCrm from "@/components/chat/AsistenteDelCrm";
import ChatWidget from "@/components/chat/ChatWidget";
import BarraMovil from "@/components/portal/BarraMovil";
import Portada from "@/components/portal/Portada";
import PublicFooter from "@/components/site/PublicFooter";
import PublicHeader from "@/components/site/PublicHeader";
import { crmPublicOrigin, fetchPortalListings, houseChatSiteKey } from "@/lib/crmPortal";
import { hoy, retoDelDia } from "@/lib/portal/reto";
import { aTarjeta } from "@/lib/portal/tarjeta";

export const metadata: Metadata = {
  title: { absolute: "Portal inmobiliario y seguridad jurídica — Verifika2" },
  description: "Mira casas en venta y alquiler, guarda las que te gusten y consulta qué está comprobado en cada anuncio y qué falta.",
  alternates: { canonical: "/" },
};
// Los anuncios entran y salen del CRM: la portada se pinta en cada visita.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const listings = await fetchPortalListings({ limit: 300, galeria: true }).catch(() => []);
  const todos = listings.map(aTarjeta);
  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)]">
      <PublicHeader current="home" />
      <Portada todos={todos} reto={retoDelDia(todos, hoy())[0] ?? null} />
      <PublicFooter />
      <AsistenteDelCrm crmOrigin={crmPublicOrigin()} siteKey={houseChatSiteKey()}>
        <ChatWidget scope="landing" defaultPersona="comprador" />
      </AsistenteDelCrm>
      <BarraMovil />
    </div>
  );
}
