import type { NextConfig } from "next";

// Las fotos del CRM pesan unos 300 KB cada una: pasan por el optimizador para que el
// móvil baje solo el tamaño que enseña. Solo la ruta pública de fotos, nada más.
const FOTOS = "/api/portal_inmueble_foto";
const crm = (process.env.CRM_PORTAL_ORIGIN || process.env.CRM_ORIGIN || "").trim();
const origenes = new Set(["https://crm.verifika2.com"]);
if (URL.canParse(crm)) origenes.add(new URL(crm).origin);

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [...origenes].map((origen) => {
      const { protocol, hostname, port } = new URL(origen);
      return { protocol: protocol === "http:" ? "http" : "https", hostname, port, pathname: FOTOS };
    }),
    deviceSizes: [480, 750, 1080, 1600],
    // La dirección de una foto no cambia si la agencia la quita o la reordena. Con copia en
    // disco, Next seguiría sirviendo una foto retirada (la revalida con un 404 y se queda la
    // vieja). Sin disco y con cinco minutos en el navegador, retirarla en el CRM la retira aquí.
    maximumDiskCacheSize: 0,
    minimumCacheTTL: 300,
  },
};

export default nextConfig;
