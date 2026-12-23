import type { NextConfig } from "next";

// Las fotos de los anuncios no pasan por el optimizador de Next: las encoge y las guarda
// `app/api/foto` (ver `lib/fotosDelCrm.ts`), que sabe cuándo el CRM ha retirado una.
const nextConfig: NextConfig = {
  images: { deviceSizes: [480, 750, 1080, 1600] },
};

export default nextConfig;
