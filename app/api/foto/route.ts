import { Saturado, fotoDelAnuncio } from "@/lib/fotosDelCrm";
import { ANCHOS_DE_FOTO } from "@/lib/portal/foto";

export const runtime = "nodejs";

const sinFoto = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

/** Foto pública de un anuncio, al tamaño pedido. Solo los tamaños de la lista. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id") || "";
  const posicion = searchParams.get("n") || "";
  const ancho = Number(searchParams.get("w"));
  // JPEG solo para los correos: hay programas que no enseñan WebP.
  const formato = searchParams.get("f") === "jpg" ? "jpeg" : "webp";
  if (!/^[\w.-]{1,80}$/.test(id) || !/^\d{1,2}$/.test(posicion) || !ANCHOS_DE_FOTO.some((a) => a === ancho)) {
    return sinFoto(400);
  }

  try {
    const foto = await fotoDelAnuncio(id, Number(posicion), ancho, formato);
    if (!foto) return sinFoto(404);
    const headers = {
      // Un minuto y solo en el navegador; después pregunta y, si es la misma, no se
      // vuelve a mandar. Así una foto retirada en el CRM deja de verse en unos minutos.
      "cache-control": "private, max-age=60",
      etag: foto.etiqueta,
      "x-content-type-options": "nosniff",
    };
    if (request.headers.get("if-none-match")?.includes(foto.etiqueta)) return new Response(null, { status: 304, headers });
    return new Response(foto.bytes, { headers: { ...headers, "content-type": `image/${formato}` } });
  } catch (error) {
    if (error instanceof Saturado) return sinFoto(503);
    // El detalle puede llevar un enlace firmado: al registro va solo el motivo.
    console.error("[foto]", error instanceof Error ? error.message : "error");
    return sinFoto(502);
  }
}
