import type { Video } from "@/lib/portal/video";

// Antes sólo había cuatro y todo lo demás (garaje, trastero, terreno…) salía como «piso».
export const PROPERTY_TYPES = [
  ["piso", "Piso"],
  ["casa", "Casa"],
  ["ático", "Ático"],
  ["local", "Local"],
  ["oficina", "Oficina"],
  ["garaje", "Garaje"],
  ["trastero", "Trastero"],
  ["terreno", "Terreno"],
  ["nave", "Nave"],
  ["edificio", "Edificio"],
] as const;

export type PropertyType = (typeof PROPERTY_TYPES)[number][0];

export function propertyTypeLabel(type: string) {
  return PROPERTY_TYPES.find(([value]) => value === type)?.[1] || "Inmueble";
}

export type Listing = {
  id: string;
  title: string;
  city: string;
  operation: "venta" | "alquiler";
  propertyType: PropertyType;
  priceLabel: string;
  priceValue: number;
  detailsShort: string;
  details: string[];
  description: string;
  verifiedAt: string;
  // La fecha de publicación tal cual llega (ISO), para ordenar y para schema.org;
  // `verifiedAt` es la misma ya escrita para leerla.
  publishedAt?: string;
  certified: boolean;
  published?: boolean;
  photo?: string | null;
  photos?: string[];
  rooms?: number;
  baths?: number;
  m2?: number;
  /** Características marcadas en la ficha de la agencia: «Terraza», «Ascensor»… */
  features?: string[];
  /** Bajada de precio registrada por el CRM en los últimos meses. */
  priceDrop?: { from: number; to: number } | null;
  /** Vídeo y visita virtual que la agencia puso en la ficha. */
  videos?: Video[];
  agencyName?: string;
  agencyLogo?: string | null;
  /** Clave pública del asistente del CRM de la agencia que publica el anuncio. */
  chatSiteKey?: string | null;
  address?: string;
  zone?: string;
  province?: string;
  lat?: number | null;
  lon?: number | null;
  seoSlug?: string;
  verificationChecks?: Array<{
    /** Con qué nombre la conoce el CRM («encargo», «cargas»…). */
    key: string;
    label: string;
    /** «warning»: se ha mirado y el comprador debe saberlo. No cuenta como comprobación favorable. */
    status: "ok" | "review" | "warning";
    /** Lo que añade el CRM, como la fecha de la nota simple. */
    detail: string;
  }>;
};

// El distintivo del anuncio. Decía «Verificado» en todos, hubiera o no papel
// detrás; ahora cuenta lo que consta en la ficha de la agencia.
export function sealLabel(listing: Pick<Listing, "certified" | "verificationChecks">) {
  if (listing.certified) return "Documentación revisada";
  const checks = listing.verificationChecks || [];
  if (!checks.length) return "Publicado";
  const ok = checks.filter((check) => check.status === "ok").length;
  return `${ok} de ${checks.length} comprobados`;
}

// En las cargas, «Consta» se leería al revés («constan cargas»): se dice con todas las letras.
export function checkStatusLabel(check: NonNullable<Listing["verificationChecks"]>[number]) {
  if (check.status === "review") return "Pendiente";
  if (check.key === "cargas") return check.status === "ok" ? "Sin cargas" : "Con cargas";
  return check.status === "ok" ? "Consta" : "A revisar";
}
