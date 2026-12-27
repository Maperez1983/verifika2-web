import type { Metadata } from "next";
import LegalPage, { Section } from "@/components/legal/LegalPage";
import { TITULAR, dato } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description: "Quién trata tus datos en Verifika2, para qué, con qué base y cómo ejercer tus derechos.",
  alternates: { canonical: "/privacidad" },
};

export default function PrivacidadPage() {
  return (
    <LegalPage title="Política de privacidad">
      <Section title="Responsable del tratamiento">
        <ul className="grid gap-1 pl-5 list-disc">
          <li>Responsable: {dato(TITULAR.razonSocial)}</li>
          <li>NIF: {dato(TITULAR.nif)}</li>
          <li>Domicilio: {dato(TITULAR.domicilio)}</li>
          <li>Contacto para protección de datos: {dato(TITULAR.emailDerechos)}</li>
        </ul>
        <p>
          Cuando contactas por un inmueble concreto, la agencia que lo publica trata también tus datos para atender tu
          solicitud, como responsable de su propia gestión comercial.
        </p>
      </Section>
      <Section title="Qué datos tratamos y para qué">
        <ul className="grid gap-2 pl-5 list-disc">
          <li>
            <strong>Solicitudes de información, de visita o de oferta</strong>, también las que envías con el formulario del chat: nombre,
            correo, teléfono, mensaje, el inmueble que te interesa, la página desde la que escribes y, si nos los indicas,
            la prioridad, el horario y el presupuesto o importe. Sirven para responderte, organizar la visita, tramitar tu
            oferta y hacer el seguimiento de tu interés. En las que envías desde la ficha o el chat, y cuando pides un
            aviso por correo, tratamos también tu dirección IP, para limitar los envíos abusivos.
          </li>
          <li>
            <strong>Área de comprador</strong>: tus datos de acceso y las solicitudes que has hecho, para que puedas
            consultarlas. Si nos dejas tu correo al pedir información, podemos crear tu acceso y enviarte el código a ese
            correo; si no, te lo damos cuando nos lo pides.
          </li>
          <li>
            <strong>Solicitudes para vender o publicar un inmueble</strong>: nombre, correo, teléfono, ciudad, tipo de
            operación y mensaje. Sirven para contactarte sobre la publicación y la revisión de la documentación del
            inmueble.
          </li>
          <li>
            <strong>Avisos por correo</strong>: tu correo y lo que nos pides vigilar (una búsqueda o el precio de unas
            casas). Sirven para escribirte cuando haya algo nuevo y para saber, sin tu correo, qué se busca
            más en el portal. No se activan hasta que lo confirmas desde tu
            correo. Si al confirmarlo marcas la casilla opcional, {dato(TITULAR.razonSocial)} también puede escribirte
            para ayudarte a encontrar casa; puedes retirarlo cuando quieras en la página de tus avisos.
          </li>
          <li>
            <strong>Portal del propietario («Mi venta»)</strong>: no está en esta web. Lo abre la agencia desde su CRM
            para informarte de la gestión de tu encargo.
          </li>
          <li>
            <strong>Estadísticas de los anuncios</strong>: se cuenta cuántas veces se ve cada anuncio, sin identificar a
            quien lo ve.
          </li>
          <li>
            <strong>Vídeos y visitas virtuales</strong>: si abres uno de otra empresa (YouTube, Vimeo, Matterport o
            Kuula), esa empresa recibe tu dirección IP y trata tus datos según su propia política.
          </li>
        </ul>
      </Section>
      <Section title="Base legal">
        <p>
          Atender una solicitud tuya o gestionar el encargo de un propietario se basa en la aplicación de medidas
          precontractuales o en la ejecución del contrato (artículo 6.1.b del RGPD). El acceso a las áreas privadas se
          basa además en el consentimiento que se recoge al entrar por primera vez (artículo 6.1.a), que puedes
          retirar en cualquier momento. Los avisos por correo se basan también en tu consentimiento, y los quitas desde
          cualquiera de los correos. No usamos tus datos para enviarte publicidad sin tu consentimiento.
        </p>
      </Section>
      <Section title="Destinatarios">
        <p>
          Tus datos se comunican a la agencia que publica el inmueble por el que preguntas o, si nos pides vender o
          publicar un inmueble, a la agencia que gestionará el encargo. Además, los proveedores
          técnicos que alojan el portal y el CRM y el que envía los correos los tratan por cuenta del responsable y sólo para prestar ese
          servicio. Si alguno estuviera fuera del Espacio Económico Europeo, la transferencia se haría con las
          garantías que exige el RGPD. No se ceden datos a terceros salvo obligación legal.
        </p>
      </Section>
      <Section title="Cuánto tiempo los conservamos">
        <p>
          Mientras dure tu interés por el inmueble o la relación con la agencia, y después durante los plazos en que
          puedan exigirse responsabilidades legales. Pasado ese tiempo se suprimen.
        </p>
        <p>
          Los avisos por correo duran un año. Si los quitas antes, borramos tu correo de los avisos en ese momento; si no
          llegas a confirmarlos, a los 7 días.
        </p>
      </Section>
      <Section title="Tus derechos">
        <p>
          Puedes pedir acceso, rectificación, supresión, oposición, limitación del tratamiento y portabilidad de tus
          datos, y retirar tu consentimiento, escribiendo a {dato(TITULAR.emailDerechos)}. Si consideras que no se han
          atendido correctamente, puedes reclamar ante la Agencia Española de Protección de Datos (www.aepd.es).
        </p>
      </Section>
    </LegalPage>
  );
}
