import type { Metadata } from "next";
import LegalPage, { Section } from "@/components/legal/LegalPage";
import { TITULAR, dato } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Aviso legal",
  description: "Datos del titular de Verifika2 y condiciones de uso del portal.",
  alternates: { canonical: "/aviso-legal" },
};

export default function AvisoLegalPage() {
  return (
    <LegalPage title="Aviso legal" actualizado="23 de diciembre de 2026">
      <Section title="Titular del sitio web">
        <p>
          En cumplimiento del artículo 10 de la Ley 34/2002, de servicios de la sociedad de la información y de
          comercio electrónico (LSSI-CE), se informa de los datos del titular de {TITULAR.web}:
        </p>
        <ul className="grid gap-1 pl-5 list-disc">
          <li>Titular: {dato(TITULAR.razonSocial)}</li>
          <li>NIF: {dato(TITULAR.nif)}</li>
          <li>Domicilio: {dato(TITULAR.domicilio)}</li>
          <li>Correo electrónico: {dato(TITULAR.email)}</li>
          {TITULAR.registro ? <li>Datos registrales: {TITULAR.registro}</li> : null}
          <li>Marca comercial: {TITULAR.marca}</li>
        </ul>
      </Section>
      <Section title="Objeto">
        <p>
          {TITULAR.marca} es un portal en el que agencias inmobiliarias publican inmuebles en venta o alquiler y en el
          que compradores, inquilinos y propietarios pueden consultar los anuncios y contactar con la agencia que
          publica cada uno.
        </p>
      </Section>
      <Section title="Información de los anuncios">
        <p>
          Cada anuncio lo publica y lo mantiene la agencia que figura en él, que es responsable de su contenido, de su
          precio y de su disponibilidad. Las comprobaciones que muestra la ficha indican qué documentos o
          verificaciones constan en la ficha de la agencia cuando consultas el anuncio; lo que figura como pendiente no
          está comprobado. La información de los anuncios no constituye una oferta vinculante ni sustituye a la nota
          simple del Registro de la Propiedad, que puede solicitarse antes de cualquier compromiso.
        </p>
      </Section>
      <Section title="Uso del portal">
        <p>
          Quien use el portal se compromete a hacerlo conforme a la ley y a no introducir datos falsos o de terceros
          sin su autorización. Las áreas privadas de comprador y de propietario son personales; el acceso está
          protegido y no debe compartirse.
        </p>
      </Section>
      <Section title="Propiedad intelectual">
        <p>
          Los textos, el diseño y las marcas del portal pertenecen a su titular o se usan con autorización. Las
          fotografías y descripciones de cada inmueble pertenecen a la agencia que lo publica. No se permite su
          reproducción con fines comerciales sin autorización.
        </p>
      </Section>
      <Section title="Responsabilidad">
        <p>
          El titular procura que el portal funcione de forma continuada y segura, pero no responde de las
          interrupciones ajenas a su control ni del contenido de los sitios a los que se enlace desde él.
        </p>
      </Section>
      <Section title="Legislación aplicable">
        <p>
          Este aviso se rige por la legislación española. Si eres consumidor, para cualquier controversia serán
          competentes los juzgados y tribunales de tu domicilio.
        </p>
      </Section>
    </LegalPage>
  );
}
