import { propertyTypeLabel, sealLabel, type Listing } from "@/lib/listings";

/** Lo justo de un anuncio para pintarlo en el navegador: sin descripción ni papeles. */
export type Tarjeta = {
  id: string;
  titulo: string;
  lugar: string;
  ciudad: string;
  operacion: Listing["operation"];
  tipo: string;
  tipoLabel: string;
  precio: number;
  precioLabel: string;
  habitaciones: number;
  banos: number;
  m2: number;
  extras: string[];
  fotos: string[];
  agencia: string;
  sello: string;
  publicado: string;
  bajada: number;
};

export function aTarjeta(listing: Listing): Tarjeta {
  return {
    id: listing.id,
    titulo: listing.title,
    lugar: [listing.zone, listing.city].filter((v, i, a) => v && a.indexOf(v) === i).join(", "),
    ciudad: listing.city,
    operacion: listing.operation,
    tipo: listing.propertyType,
    tipoLabel: propertyTypeLabel(listing.propertyType),
    precio: listing.priceValue,
    precioLabel: listing.priceLabel,
    habitaciones: listing.rooms || 0,
    banos: listing.baths || 0,
    m2: listing.m2 || 0,
    extras: listing.features || [],
    fotos: listing.photos?.length ? listing.photos : listing.photo ? [listing.photo] : [],
    agencia: listing.agencyName || "",
    sello: sealLabel(listing),
    publicado: listing.publishedAt || "",
    bajada: listing.priceDrop ? listing.priceDrop.from - listing.priceDrop.to : 0,
  };
}

export const euros = (n: number) => `${Math.round(n).toLocaleString("es-ES", { useGrouping: "always" })}\u00a0€`;

export function datos(t: Tarjeta): string[] {
  return [
    t.habitaciones ? `${t.habitaciones} hab.` : "",
    t.banos ? `${t.banos} ${t.banos === 1 ? "baño" : "baños"}` : "",
    t.m2 ? `${t.m2.toLocaleString("es-ES", { maximumFractionDigits: 1 })} m²` : "",
  ].filter(Boolean);
}
