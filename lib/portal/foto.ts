// Dirección de una foto de anuncio en el tamaño que hace falta. La usan el navegador
// (para pedirla) y `app/api/foto` (para saber qué tamaños valen).

export const ANCHOS_DE_FOTO = [384, 480, 750, 1080, 1600] as const;
export const RUTA_DE_FOTO_DEL_CRM = "/api/portal_inmueble_foto";

/** `loader` de next/image. Lo que no sea una foto del CRM se deja como está. */
export function fotoAMedida({ src, width }: { src: string; width: number }) {
  if (!URL.canParse(src)) return src;
  const url = new URL(src);
  const id = url.searchParams.get("id");
  if (url.pathname !== RUTA_DE_FOTO_DEL_CRM || !id) return src;
  const ancho = ANCHOS_DE_FOTO.find((a) => a >= width) ?? ANCHOS_DE_FOTO[ANCHOS_DE_FOTO.length - 1];
  return `/api/foto?${new URLSearchParams({ id, n: url.searchParams.get("n") || "0", w: String(ancho) })}`;
}
