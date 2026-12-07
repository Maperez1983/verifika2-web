import type { MetadataRoute } from "next";

// Las áreas privadas y la API no tienen nada que indexar.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Con «$» y «/»: «/comprador» a secas también cerraría «/compradores», que es pública.
      disallow: ["/api/", "/admin", "/owner", "/comprador$", "/comprador/", "/acceso", "/interes"],
    },
    sitemap: "https://www.verifika2.com/sitemap.xml",
  };
}
