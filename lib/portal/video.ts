export type Video = { titulo: string; de: string; url: string; marco: string };

const REPRODUCTORES: Array<{ de: string; sitios: string[]; marco: (u: URL) => string }> = [
  {
    de: "YouTube",
    sitios: ["youtube.com", "youtu.be"],
    marco: (u) => {
      const id = u.hostname.endsWith("youtu.be")
        ? u.pathname.slice(1)
        : u.searchParams.get("v") || u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] || "";
      return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1` : "";
    },
  },
  {
    de: "Vimeo",
    sitios: ["vimeo.com", "player.vimeo.com"],
    marco: (u) => {
      const id = u.pathname.match(/\/(\d{6,12})(?:\/|$)/)?.[1];
      return id ? `https://player.vimeo.com/video/${id}?autoplay=1` : "";
    },
  },
  {
    de: "Matterport",
    sitios: ["my.matterport.com"],
    marco: (u) => {
      const id = u.searchParams.get("m") || "";
      return /^[A-Za-z0-9]{6,20}$/.test(id) ? `https://my.matterport.com/show/?m=${id}&play=1` : "";
    },
  },
  { de: "Kuula", sitios: ["kuula.co"], marco: (u) => (u.pathname.startsWith("/share/") ? `https://kuula.co${u.pathname}` : "") },
];

/**
 * El vídeo o la visita virtual que la agencia puso en la ficha. Los de un reproductor
 * conocido (los mismos que admite el CRM) se ven aquí; los demás, `marco` vacío: un enlace.
 */
export function leeVideo(titulo: string, crudo: unknown): Video | null {
  const texto = String(crudo ?? "").trim();
  if (!URL.canParse(texto)) return null;
  const u = new URL(texto);
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const sitio = u.hostname.replace(/^(?:www|m)\./, "");
  const r = REPRODUCTORES.find((x) => x.sitios.includes(sitio));
  return { titulo, de: r?.de || sitio, url: u.toString(), marco: r?.marco(u) || "" };
}
