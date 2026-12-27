import type { Metadata } from "next";
import LegalPage, { Section } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Política de cookies",
  description: "Qué cookies y almacenamiento local usa Verifika2. No hay cookies de publicidad ni de analítica de terceros.",
  alternates: { canonical: "/cookies" },
};

const rows = [
  ["v2_buyer_session", "Cookie", "Mantener abierta la sesión del área de comprador", "7 días"],
  ["v2_owner_session", "Cookie", "Mantener abierta la sesión del área de propietario", "7 días"],
  ["v2_portal_auth", "Cookie", "Mantener abierta la sesión de acceso privado al portal", "7 días"],
  ["v2_admin_auth", "Cookie", "Mantener abierta la sesión del equipo que gestiona el portal", "8 horas"],
  ["Visto de cada anuncio", "Almacenamiento local", "Contar una sola visita por anuncio y navegador", "Hasta que lo borres"],
  ["Tus guardados", "Almacenamiento local", "Recordar los inmuebles que guardas (título, zona, precio y fecha en que los guardaste), los que descartas y la fecha de tu última visita, para enseñarte los cambios cuando vuelvas. No sale de tu navegador salvo que envíes tu lista (el enlace lleva los identificadores de esos inmuebles) o que pidas que te avisemos si bajan de precio", "Hasta que lo borres"],
  ["Tu mejor resultado", "Almacenamiento local", "Recordar tu mejor puntuación en «¿Cuánto cuesta?». No sale de tu navegador", "Hasta que lo borres"],
  ["Conversación del asistente", "Almacenamiento local", "Conservar la conversación del asistente, que puede incluir el nombre, el teléfono o correo y el código de comprador que aparezcan en ella", "Hasta que lo borres"],
];

export default function CookiesPage() {
  return (
    <LegalPage title="Política de cookies" actualizado="23 de diciembre de 2026">
      <Section title="Qué usamos">
        <p>
          Verifika2 sólo usa cookies técnicas y almacenamiento local de tu navegador, necesarios para que el portal
          funcione. No usamos cookies de publicidad ni de analítica de terceros, por eso no te pedimos consentimiento
          para ellas (artículo 22.2 de la LSSI-CE).
        </p>
      </Section>
      <Section title="Detalle">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[color:var(--border)] text-slate-500">
                <th className="py-2 pr-3 font-medium">Nombre</th>
                <th className="py-2 pr-3 font-medium">Tipo</th>
                <th className="py-2 pr-3 font-medium">Para qué</th>
                <th className="py-2 font-medium">Duración</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([nombre, tipo, para, duracion]) => (
                <tr key={nombre} className="border-b border-[color:var(--border)] align-top">
                  <td className="py-2 pr-3 font-medium">{nombre}</td>
                  <td className="py-2 pr-3">{tipo}</td>
                  <td className="py-2 pr-3">{para}</td>
                  <td className="py-2">{duracion}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="Vídeos y visitas virtuales">
        <p>
          Algunas fichas tienen un vídeo o una visita virtual de otra empresa (YouTube, Vimeo, Matterport o Kuula). No
          se carga nada suyo hasta que pulsas para verlo. A partir de ahí, esa empresa recibe tu dirección IP y puede
          usar sus propias cookies, según su política.
        </p>
      </Section>
      <Section title="Cómo borrarlas">
        <p>
          Puedes borrar las cookies y el almacenamiento local desde la configuración de tu navegador. Si borras las de
          sesión, tendrás que volver a entrar en tu área privada.
        </p>
      </Section>
    </LegalPage>
  );
}
