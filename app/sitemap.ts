import type { MetadataRoute } from "next";
import { fetchPortalListings } from "@/lib/crmPortal";

const BASE_URL = "https://www.verifika2.com";

// Se rehace cada hora: los anuncios entran y salen del CRM.
export const revalidate = 3600;

const PAGINAS = [
  "", "/inmuebles", "/descubrir", "/adivina", "/plataforma", "/verificacion", "/seguridad-juridica", "/como-funciona", "/certificacion",
  "/compradores", "/propietarios", "/propietarios/acceso", "/profesionales", "/publicar", "/dossier-verifika2",
  "/aviso-legal", "/privacidad", "/cookies",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const listings = await fetchPortalListings({ limit: 300 }).catch(() => []);
  return [
    ...PAGINAS.map((path) => ({ url: `${BASE_URL}${path}` })),
    ...listings.map((listing) => ({
      url: `${BASE_URL}/inmuebles/${listing.id}`,
      lastModified: listing.publishedAt ? new Date(listing.publishedAt.replace(" ", "T")) : undefined,
    })),
  ];
}
