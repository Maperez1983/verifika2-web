export type Listing = {
  id: string;
  title: string;
  city: string;
  operation: "venta" | "alquiler";
  propertyType: "piso" | "casa" | "ático" | "local";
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
  agencyName?: string;
  agencyLogo?: string | null;
  address?: string;
  zone?: string;
  province?: string;
  lat?: number | null;
  lon?: number | null;
  seoSlug?: string;
  verificationChecks?: Array<{
    label: string;
    status: "ok" | "review";
  }>;
};

// El distintivo del anuncio. Decía «Verificado» en todos, hubiera o no papel
// detrás; ahora cuenta lo que consta en la ficha de la agencia.
export function sealLabel(listing: Pick<Listing, "certified" | "verificationChecks">) {
  if (listing.certified) return "Certificado";
  const checks = listing.verificationChecks || [];
  if (!checks.length) return "Publicado";
  const ok = checks.filter((check) => check.status === "ok").length;
  return `${ok} de ${checks.length} comprobados`;
}
