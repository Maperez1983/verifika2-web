import type { Metadata } from "next";
import GaleriaDelAnuncio from "@/components/listings/GaleriaDelAnuncio";
import Link from "next/link";
import { notFound } from "next/navigation";
import { crmPublicOrigin, fetchPortalListing, fetchPortalListings, houseChatSiteKey } from "@/lib/crmPortal";
import { checkStatusLabel, propertyTypeLabel, type Listing } from "@/lib/listings";
import { parecido } from "@/lib/portal/buscar";
import { aTarjeta, euros } from "@/lib/portal/tarjeta";
import Compartir from "@/components/portal/Compartir";
import Corazon from "@/components/portal/Corazon";
import Cuota from "@/components/portal/Cuota";
import Fila from "@/components/portal/Fila";
import Avisame from "@/components/portal/Avisame";
import Videos from "@/components/portal/Videos";
import { hayCorreo } from "@/lib/avisos/correo";
import ChatWidget from "@/components/chat/ChatWidget";
import AsistenteDelCrm from "@/components/chat/AsistenteDelCrm";
import ViewTracker from "@/components/track/ViewTracker";
import PublicHeader from "@/components/site/PublicHeader";
import PublicFooter from "@/components/site/PublicFooter";
import AgencyBadge from "@/components/listings/AgencyBadge";

type PageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  const listing = await fetchPortalListing(id).catch(() => null);
  if (!listing) return { title: "Inmueble" };
  const canonical = `/inmuebles/${listing.id}`;
  const image = listing.photo || undefined;
  return {
    title: listing.title,
    description: `${listing.city} · ${listing.priceLabel} · Publica ${listing.agencyName || "Grupo Modernia"}. Verifika2 ordena la información del anuncio.`,
    alternates: { canonical },
    openGraph: {
      title: listing.title,
      description: `${listing.priceLabel} · ${listing.detailsShort}`,
      images: image ? [{ url: image }] : undefined,
    },
  };
}

export default async function ListingDetailPage({ params }: PageProps) {
  const { id } = await params;
  const [listing, otros] = await Promise.all([
    fetchPortalListing(id).catch(() => null),
    fetchPortalListings({ limit: 300, galeria: true }).catch(() => []),
  ]);
  if (!listing) notFound();
  const t = aTarjeta(listing);
  const parecidos = otros
    .filter((otro) => otro.id !== listing.id)
    .map((otro) => ({ t: aTarjeta(otro), puntos: parecido(t, aTarjeta(otro)) }))
    .filter((otro) => otro.puntos >= 0.3)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, 8);
  // 0,0 es el golfo de Guinea: un inmueble ahí es un dato vacío, no una ubicación.
  const hasCoordinates =
    typeof listing.lat === "number" && typeof listing.lon === "number" && !(listing.lat === 0 && listing.lon === 0);
  const mapHref = hasCoordinates
    ? `https://www.openstreetmap.org/?mlat=${listing.lat}&mlon=${listing.lon}#map=16/${listing.lat}/${listing.lon}`
    : null;
  const lugar = [listing.address, listing.zone, listing.city, listing.province]
    .filter((v, i, a) => v && a.indexOf(v) === i)
    .join(", ");
  const agencia = listing.agencyName || "Grupo Modernia";
  const pide = (tipo: string, motivo = "") =>
    `/interes?listing=${encodeURIComponent(listing.id)}&tipo=${tipo}${motivo ? `&motivo=${motivo}` : ""}&next=${encodeURIComponent(`/inmuebles/${listing.id}`)}`;
  const dossier = `/dossier-verifika2?listing=${encodeURIComponent(listing.id)}&next=${encodeURIComponent(`/inmuebles/${listing.id}`)}`;
  const comprobaciones = listing.verificationChecks || [];
  const cifras: Array<[string, string]> = [
    [listing.rooms ? String(listing.rooms) : "", listing.rooms === 1 ? "habitación" : "habitaciones"],
    [listing.baths ? String(listing.baths) : "", listing.baths === 1 ? "baño" : "baños"],
    [listing.m2 ? listing.m2.toLocaleString("es-ES", { maximumFractionDigits: 1 }) : "", "m²"],
    [listing.m2 && listing.priceValue && listing.operation === "venta" ? euros(listing.priceValue / listing.m2) : "", "por m²"],
  ];
  const otrosDatos = [...listing.details.filter((d) => !/\d (habitaci|baño)|m²$/.test(d) && d !== listing.zone), ...(listing.features || [])];

  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)] text-[color:var(--foreground)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildListingJsonLd(listing)) }}
      />
      <PublicHeader current="portal" showBack backHref="/inmuebles" backLabel="Inmuebles" />

      <main className="flex-1 pb-12">
        <div className="mx-auto w-full max-w-7xl md:px-5 md:pt-5">
          <GaleriaDelAnuncio fotos={t.fotos} titulo={listing.title} tipo={listing.propertyType} />
        </div>

        <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 pt-6 lg:grid-cols-[1fr_360px]">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-600">
              {propertyTypeLabel(listing.propertyType)} en {listing.operation === "alquiler" ? "alquiler" : "venta"}
            </p>
            <h1 className="pt-1 text-balance text-2xl font-semibold leading-tight tracking-tight md:text-4xl">{listing.title}</h1>
            <p className="pt-3 text-4xl font-semibold tracking-tight">{listing.priceLabel}</p>
            {listing.priceDrop ? (
              <p className="pt-1 text-sm font-semibold text-emerald-800">{`Ha bajado ${euros(t.bajada)}. Antes costaba ${euros(listing.priceDrop.from)}.`}</p>
            ) : null}
            <div className="flex flex-wrap gap-2 pt-4">
              <Corazon t={t} conTexto />
              <Compartir titulo={listing.title} texto={`${listing.title} · ${listing.priceLabel}`} ruta={`/inmuebles/${listing.id}`} />
              {hayCorreo() && listing.priceValue > 0 ? (
                <Avisame que={{ tipo: "precio", casas: [listing.id] }} boton="Avísame si baja" titulo="Te avisamos si baja de precio" detalle="Te escribiremos si la agencia baja el precio de esta casa." />
              ) : null}
            </div>

            <dl className="mt-6 flex flex-wrap gap-x-9 gap-y-4 border-y border-[color:var(--border)] py-5">
              {cifras.filter(([n]) => n).map(([n, que]) => (
                <div key={que} className="flex flex-col-reverse">
                  <dt className="text-sm text-slate-600">{que}</dt>
                  <dd className="text-2xl font-semibold tabular-nums tracking-tight">{n}</dd>
                </div>
              ))}
            </dl>

            <p className="whitespace-pre-line pt-6 text-base leading-7 text-slate-800">{listing.description}</p>
            {otrosDatos.length ? (
              <ul className="flex flex-wrap gap-2 pt-5">
                {otrosDatos.map((d) => <li key={d} className="rounded-full bg-white px-4 py-2 text-sm font-medium">{d}</li>)}
              </ul>
            ) : null}

            {listing.videos?.length ? <Videos videos={listing.videos} /> : null}

            <section className="pt-10">
              <h2 className="text-xl font-semibold tracking-tight">Dónde está</h2>
              <p className="pt-2 text-slate-800">{lugar || listing.city}</p>
              <p className="pt-1 text-sm text-slate-600">
                {mapHref || listing.address ? null : `${agencia} te confirma la dirección al gestionar la visita.`}
                {mapHref ? <a href={mapHref} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center font-semibold text-[#0B1D33] underline underline-offset-4">Ver en el mapa</a> : null}
              </p>
            </section>

            <section id="documentacion" className="scroll-mt-20 pt-10">
              <h2 className="text-xl font-semibold tracking-tight">Qué está comprobado y qué falta</h2>
              {comprobaciones.length ? (
                <ul className="mt-3 divide-y divide-[color:var(--border)] rounded-2xl border border-[color:var(--border)] bg-white px-4">
                  {comprobaciones.map((c) => (
                    <li key={c.label} className="flex items-center justify-between gap-4 py-3 text-sm">
                      <span>
                        {c.label}
                        {c.detail ? <span className="block pt-1 text-slate-600">{c.detail}</span> : null}
                      </span>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${c.status === "ok" ? "bg-emerald-50 text-emerald-800" : c.status === "warning" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
                        {checkStatusLabel(c)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className="pt-2 text-sm text-slate-600">La agencia aún no ha registrado comprobaciones de este anuncio.</p>}
              <p className="pt-3 text-sm leading-6 text-slate-600">
                «Consta» quiere decir que el documento o la comprobación figura en la ficha de la agencia. «Pendiente» no es un defecto del inmueble: es algo que falta por aportar, revisar o actualizar.
                {comprobaciones.some((c) => c.key === "cargas" && c.status !== "review") ? " Lo que se dice de las cargas lo apunta la agencia y puede cambiar: pide una nota simple reciente antes de reservar o firmar." : ""}
                {listing.verifiedAt ? ` Publicado el ${listing.verifiedAt}.` : ""}{" "}
                <Link href="/verificacion" className="font-medium underline underline-offset-4">Qué significa cada una</Link>
              </p>
              <p className="pt-3 text-sm leading-6 text-slate-600">
                ¿Quieres una revisión documental antes de ofertar? Es un servicio aparte, bajo solicitud: verificación básica desde 49 € y dossier completo desde 149 € (precios orientativos).{" "}
                <Link href={dossier} className="font-medium underline underline-offset-4">Ver qué incluyen</Link>
              </p>
            </section>

            {listing.operation === "venta" && listing.priceValue > 0 ? <div className="pt-10"><Cuota precio={listing.priceValue} /></div> : null}
          </div>

          <aside>
            <div className="sticky top-20 grid gap-4">
              <div className="rounded-2xl border border-[color:var(--border)] bg-white p-5">
                <AgencyBadge name={agencia} logo={listing.agencyLogo} />
                <div className="hidden gap-2 pt-5 lg:grid">
                  <Link href={pide("visita")} className="inline-flex h-12 items-center justify-center rounded-full bg-[#F2C14E] px-5 font-semibold text-[#0B1D33] hover:bg-[#ffd56f]">Pedir visita</Link>
                  <Link href={pide("info")} className="inline-flex h-12 items-center justify-center rounded-full border border-slate-300 px-5 font-semibold hover:bg-[color:var(--surface-2)]">Solicitar info</Link>
                </div>
                <p className="pt-5 text-sm font-semibold">Qué quieres hacer</p>
                <ul className="pt-1 text-sm">
                  {[
                    [pide("info", "documentacion"), "Pedir documentación"],
                    [pide("info", "oferta"), "Hacer una oferta"],
                    [pide("contacto", "duda"), "Preguntar una duda"],
                    [pide("contacto", "acceso_propietario"), "Soy el propietario: pedir mi acceso"],
                  ].map(([href, texto]) => (
                    <li key={texto}><Link href={href} className="flex min-h-11 items-center underline-offset-4 hover:underline">{texto}</Link></li>
                  ))}
                </ul>
              </div>
            </div>
          </aside>
        </div>

        <Fila titulo="Se parecen a esta" items={parecidos.map(({ t: otro }) => ({ t: otro }))} />
      </main>

      {/* En el móvil, contactar siempre a mano. */}
      <div className="v2-contacto fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 gap-2 border-t border-[color:var(--border)] bg-white px-4 pt-2.5 lg:hidden">
        <Link href={pide("info")} className="inline-flex h-12 items-center justify-center rounded-full border border-slate-300 font-semibold">Solicitar info</Link>
        <Link href={pide("visita")} className="inline-flex h-12 items-center justify-center rounded-full bg-[#F2C14E] font-semibold text-[#0B1D33]">Pedir visita</Link>
      </div>
      <AsistenteDelCrm
        crmOrigin={crmPublicOrigin()}
        siteKey={listing.chatSiteKey || houseChatSiteKey()}
        listingId={listing.id}
      >
        <ChatWidget
          scope="listing"
          defaultPersona="comprador"
          listing={{
            id: listing.id,
            title: listing.title,
            city: listing.city,
            operation: listing.operation,
            verifiedAt: listing.verifiedAt,
            certified: listing.certified,
            priceLabel: listing.priceLabel,
            detailsShort: listing.detailsShort,
          }}
        />
      </AsistenteDelCrm>
      <ViewTracker listingId={listing.id} />
      <PublicFooter />
    </div>
  );
}

// JSON.stringify no escapa «<»: un anuncio con «</script>» en el texto cerraría la
// etiqueta y metería HTML propio en la ficha pública. \u003c es el mismo carácter en JSON.
function serializeJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function buildListingJsonLd(listing: Listing) {
  const url = `https://www.verifika2.com/inmuebles/${listing.id}`;
  return {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    name: listing.title,
    description: listing.description,
    url,
    image: listing.photos?.length ? listing.photos : listing.photo ? [listing.photo] : undefined,
    datePosted: listing.publishedAt || undefined,
    address: {
      "@type": "PostalAddress",
      addressLocality: listing.city,
      addressRegion: listing.province,
      streetAddress: listing.address,
    },
    offers: {
      "@type": "Offer",
      price: listing.priceValue || undefined,
      priceCurrency: "EUR",
      availability: "https://schema.org/InStock",
      businessFunction:
        listing.operation === "alquiler"
          ? "https://schema.org/LeaseOut"
          : "https://schema.org/Sell",
    },
    provider: {
      "@type": "Organization",
      name: listing.agencyName || "Grupo Modernia",
      logo: listing.agencyLogo?.startsWith("http") ? listing.agencyLogo : "https://www.verifika2.com/brand/grupo_modernia_logo.png",
    },
  };
}
