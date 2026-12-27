// Datos del titular del portal, para el aviso legal, la privacidad y el
// consentimiento. Un solo sitio: si cambia el domicilio, cambia en todas.
// Sólo datos reales que facilite el titular; lo que esté vacío se muestra como
// pendiente, nunca se rellena con un dato inventado.
export const TITULAR = {
  razonSocial: "Estudio Velazquez 2012, S.L.",
  nif: "B93227643",
  domicilio: "Ildefonso Marzo, 18, 29003 Málaga",
  email: "info@grupomodernia.es",
  // Para ejercer los derechos de protección de datos (`email_rgpd` de la empresa).
  emailDerechos: "info@grupomodernia.es",
  registro: "Inscrita en el Registro Mercantil de Málaga el 1 de octubre de 2012",
  marca: "Verifika2",
  web: "https://www.verifika2.com",
};

export const ACTUALIZADO = "27 de diciembre de 2026";

// Versión de la política de privacidad del portal (/privacidad) que acepta quien deja sus
// datos en un formulario propio del portal, como «Publicar» o el del chat. Se guarda con cada solicitud
// para saber qué texto aceptó. Cámbiala cuando cambie /privacidad (y ACTUALIZADO).
export const PRIVACIDAD_VERSION = "privacidad-portal-2026-12-27-2";

export function dato(valor: string) {
  return valor.trim() || "Pendiente de completar por el titular";
}

export function titularCompleto() {
  return Boolean(TITULAR.razonSocial && TITULAR.nif && TITULAR.domicilio && TITULAR.email);
}
