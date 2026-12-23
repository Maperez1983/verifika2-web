import type { Metadata } from "next";
import BarraMovil from "@/components/portal/BarraMovil";
import Guardados from "@/components/portal/Guardados";
import PublicFooter from "@/components/site/PublicFooter";
import PublicHeader from "@/components/site/PublicHeader";
import { fetchPortalListings } from "@/lib/crmPortal";
import { hayCorreo } from "@/lib/avisos/correo";
import { aTarjeta } from "@/lib/portal/tarjeta";

// Es la lista de cada uno: no tiene nada que indexar.
export const metadata: Metadata = { title: "Tus guardados", robots: { index: false, follow: true } };

export default async function GuardadosPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lista = (await searchParams)?.lista;
  const compartidos = String((Array.isArray(lista) ? lista[0] : lista) || "").split(",").filter(Boolean).slice(0, 60);
  const listings = await fetchPortalListings({ limit: 300, galeria: true }).catch(() => []);
  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)]">
      <PublicHeader current="saved" />
      <Guardados todos={listings.map(aTarjeta)} compartidos={compartidos} avisos={hayCorreo()} />
      <PublicFooter />
      <BarraMovil />
    </div>
  );
}
