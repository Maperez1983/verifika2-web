import nodemailer from "nodemailer";
import { TITULAR } from "@/lib/legal";
import type { Tarjeta } from "@/lib/portal/tarjeta";
import { datos, euros } from "@/lib/portal/tarjeta";
import { RUTA_DE_FOTO_DEL_CRM } from "@/lib/portal/foto";

/** Sin servidor de correo configurado, el portal no ofrece los avisos ni envía códigos de acceso. */
export function hayCorreo() {
  return Boolean(process.env.SMTP_HOST && process.env.AVISOS_FROM);
}

export const web = () => (process.env.AVISOS_WEB || TITULAR.web).replace(/\/+$/, "");
export const enlaceDeAvisos = (token: string, extra: Record<string, string> = {}) =>
  `${web()}/avisos?${new URLSearchParams({ t: token, ...extra })}`;

function transporte() {
  const host = process.env.SMTP_HOST || "";
  const port = Number(process.env.SMTP_PORT) || 587;
  const local = host === "127.0.0.1";
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    // La clave no viaja nunca sin cifrar; la prueba automática usa un servidor local.
    requireTLS: !local && port !== 465,
    ignoreTLS: local,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || "" } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
}

export type Novedad = { t: Tarjeta; antes: number };
export type Bloque = { titulo: string; novedades: Novedad[] };

const html = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const boton = (href: string, texto: string) =>
  `<a href="${html(href)}" style="display:inline-block;background:#0B1D33;color:#ffffff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px">${html(texto)}</a>`;

function pagina(cuerpo: string, pie: string) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#f5f6f9;color:#0B1D33;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;padding:24px 16px"><p style="font-size:20px;font-weight:700;margin:0 0 16px">Verifika2</p>
<div style="background:#ffffff;border-radius:16px;padding:24px">${cuerpo}</div>
<p style="font-size:13px;color:#475569;margin:20px 4px 0">${pie}<br>${html(TITULAR.razonSocial)} · ${html(TITULAR.domicilio)} · <a href="${web()}/privacidad" style="color:#475569">Privacidad</a></p></div></body></html>`;
}

export async function enviaConfirmacion({ email, token, id, resumen }: { email: string; token: string; id: string; resumen: string }) {
  const enlace = enlaceDeAvisos(token, { confirma: id });
  await transporte().sendMail({
    from: process.env.AVISOS_FROM,
    to: { name: "", address: email },
    subject: "Confirma tu aviso de Verifika2",
    text: `Nos has pedido este aviso: ${resumen}.\n\nPara activarlo, confírmalo aquí:\n${enlace}\n\nSi no lo has pedido tú, no hagas nada: sin confirmar no te escribiremos y borraremos tu correo en 7 días.\n\n${TITULAR.razonSocial} · ${web()}/privacidad`,
    html: pagina(
      `<h1 style="font-size:22px;margin:0 0 12px">Confirma tu aviso</h1><p style="margin:0 0 8px">Nos has pedido este aviso:</p><p style="margin:0 0 20px;font-weight:600">${html(resumen)}</p><p style="margin:0">${boton(enlace, "Confirmar mi aviso")}</p>`,
      "Si no lo has pedido tú, no hagas nada: sin confirmar no te escribiremos y borraremos tu correo en 7 días.",
    ),
  });
}

export async function enviaCodigoDeComprador({ email, code }: { email: string; code: string }) {
  const enlace = `${web()}/comprador/acceso`;
  const aviso = "No compartas este código con nadie. Si no has pedido información en Verifika2, puedes ignorar este correo.";
  await transporte().sendMail({
    from: process.env.AVISOS_FROM,
    to: { name: "", address: email },
    subject: "Tu código para entrar en Verifika2",
    text: `Con este código entras en tu área de comprador, donde ves las solicitudes que has hecho con este correo:\n\n${code}\n\nEntra aquí con este correo y el código:\n${enlace}\n\nGuárdalo: te sirve para las próximas veces. Si lo pierdes, pide otro en ${TITULAR.email}.\n\n${aviso}\n\n${TITULAR.razonSocial} · ${web()}/privacidad`,
    html: pagina(
      `<h1 style="font-size:22px;margin:0 0 12px">Tu código de acceso</h1><p style="margin:0 0 8px">Con este código entras en tu área de comprador, donde ves las solicitudes que has hecho con este correo:</p><p style="margin:0 0 20px;font-size:24px;font-weight:700;letter-spacing:1px">${html(code)}</p><p style="margin:0 0 20px">${boton(enlace, "Entrar en mi área")}</p><p style="margin:0">Entra con este correo y el código. Guárdalo: te sirve para las próximas veces. Si lo pierdes, pide otro en ${TITULAR.email}.</p>`,
      aviso,
    ),
  });
}

// En el correo la foto va en JPEG: hay programas de correo que no enseñan WebP.
function fotoParaCorreo(t: Tarjeta) {
  const src = t.fotos[0];
  if (!src || !URL.canParse(src)) return "";
  const url = new URL(src);
  const id = url.searchParams.get("id");
  if (url.pathname !== RUTA_DE_FOTO_DEL_CRM || !id) return "";
  return `${web()}/api/foto?${new URLSearchParams({ id, n: url.searchParams.get("n") || "0", w: "750", f: "jpg" })}`;
}

export async function enviaNovedades({ email, token, bloques }: { email: string; token: string; bloques: Bloque[] }) {
  const todas = bloques.flatMap((b) => b.novedades);
  const bajadas = todas.filter((n) => n.antes).length;
  const nuevas = todas.length - bajadas;
  const asunto = [
    nuevas ? `${nuevas} ${nuevas === 1 ? "casa que encaja" : "casas que encajan"} con lo que buscas` : "",
    bajadas ? (nuevas ? `${bajadas} ${bajadas === 1 ? "bajada" : "bajadas"} de precio` : bajadas === 1 ? "Ha bajado una casa que sigues" : `Han bajado ${bajadas} casas que sigues`) : "",
  ].filter(Boolean).join(" y ");
  const gestion = enlaceDeAvisos(token);
  const ficha = (n: Novedad) => `${web()}/inmuebles/${encodeURIComponent(n.t.id)}`;
  const detalle = (n: Novedad) => [n.t.tipoLabel, ...datos(n.t)].join(" · ");
  const bajada = (n: Novedad) => (n.antes ? `Ha bajado ${euros(n.antes - n.t.precio)} (antes ${euros(n.antes)})` : "");
  const MAX = 12;

  await transporte().sendMail({
    from: process.env.AVISOS_FROM,
    to: { name: "", address: email },
    subject: asunto,
    headers: {
      "List-Unsubscribe": `<${web()}/api/avisos/baja?${new URLSearchParams({ t: token })}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    text: `${bloques.map((b) => `${b.titulo}\n\n${b.novedades.slice(0, MAX).map((n) => [`${n.t.precioLabel} · ${detalle(n)}`, n.t.lugar, bajada(n), ficha(n)].filter(Boolean).join("\n")).join("\n\n")}${b.novedades.length > MAX ? `\n\nY ${b.novedades.length - MAX} más en ${web()}/inmuebles` : ""}`).join("\n\n\n")}\n\n\nVer o quitar tus avisos: ${gestion}\n${TITULAR.razonSocial} · ${web()}/privacidad`,
    html: pagina(
      bloques.map((b, i) => `<h1 style="font-size:20px;margin:${i ? "28px" : "0"} 0 16px">${html(b.titulo)}</h1>${b.novedades.slice(0, MAX).map((n) => {
        const foto = fotoParaCorreo(n.t);
        return `<a href="${html(ficha(n))}" style="display:block;color:#0B1D33;text-decoration:none;margin:0 0 24px">${foto ? `<img src="${html(foto)}" alt="" width="512" style="display:block;width:100%;max-width:512px;height:auto;border-radius:12px;margin:0 0 10px">` : ""}<span style="display:block;font-size:20px;font-weight:700">${html(n.t.precioLabel)}</span>${n.antes ? `<span style="display:block;color:#065f46;font-weight:600">${html(bajada(n))}</span>` : ""}<span style="display:block">${html(detalle(n))}</span><span style="display:block;color:#475569">${html(n.t.lugar || n.t.titulo)}</span></a>`;
      }).join("")}${b.novedades.length > MAX ? `<p>Y ${b.novedades.length - MAX} más en <a href="${web()}/inmuebles">verifika2.com</a>.</p>` : ""}`).join(""),
      `Te escribimos porque pediste este aviso. <a href="${html(gestion)}" style="color:#475569">Ver o quitar tus avisos</a>`,
    ),
  });
}
