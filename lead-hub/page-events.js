// Contador de visitas de verifika2.com, sin cookies ni almacenamiento en el navegador.
// Solo se guarda la ruta visitada y de dónde viene (instagram, google…), nunca la IP,
// el navegador ni nada que identifique a la persona.

const FUENTES_CONOCIDAS = [
  ["instagram", /(^|\.)instagram\.com$|^l\.instagram\.com$/],
  ["facebook", /(^|\.)facebook\.com$|(^|\.)fb\.com$/],
  ["google", /(^|\.)google\.[a-z.]+$/],
  ["bing", /(^|\.)bing\.com$/],
  ["linkedin", /(^|\.)linkedin\.com$|^lnkd\.in$/],
  ["whatsapp", /(^|\.)whatsapp\.(com|net)$|^wa\.me$/],
  ["grupomodernia", /(^|\.)grupomodernia\.es$/],
];

export function normalizePath(value) {
  if (typeof value !== "string") return "";
  let path = value.trim().split("?")[0].split("#")[0];
  if (!path.startsWith("/") || path.startsWith("//")) return "";
  path = path.replace(/[^\w\-/.~%]/g, "").slice(0, 200);
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path || "/";
}

// `utm` gana (lo ponemos nosotros en los enlaces de Instagram); si no hay, el dominio
// del que viene la visita, agrupado en unas pocas fuentes. Lo demás es «otra web».
export function normalizeSource({ utm, referrerHost, siteHost } = {}) {
  const u = typeof utm === "string" ? utm.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) : "";
  if (u) return u;
  const host = typeof referrerHost === "string" ? referrerHost.trim().toLowerCase().replace(/^www\./, "") : "";
  const propio = typeof siteHost === "string" ? siteHost.trim().toLowerCase().replace(/^www\./, "") : "";
  if (!host || host === propio || host.endsWith("verifika2.com")) return "directo";
  for (const [nombre, patron] of FUENTES_CONOCIDAS) {
    if (patron.test(host)) return nombre;
  }
  return "otra web";
}

// Rutas que no cuentan como visita del público.
export function isCountable(path) {
  if (!path) return false;
  return !/^\/(admin|api|_next|acceso|comprador|healthz)(\/|$)/.test(path);
}
