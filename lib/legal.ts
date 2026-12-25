// Datos del titular del portal, para el aviso legal, la privacidad y el
// consentimiento. Un solo sitio: si cambia el domicilio, cambia en todas.
// Sólo datos reales que facilite el titular; lo que esté vacío se muestra como
// pendiente, nunca se rellena con un dato inventado.
export const TITULAR = {
  razonSocial: "Inmovere Proyect, S.L.",
  // Tiene un solo socio, y sus estatutos obligan a decirlo en los documentos.
  forma: "Sociedad unipersonal",
  nif: "B26798199",
  domicilio: "Calle Antonio Chacón, 5, 29003 Málaga",
  email: "info@grupomodernia.es",
  // Para ejercer los derechos de protección de datos (`email_rgpd` de la empresa).
  emailDerechos: "info@grupomodernia.es",
  registro: "Registro Mercantil de Málaga, hoja MA-197044, inscripción 1.ª. EUID ES29023.000689079",
  marca: "Verifika2",
  web: "https://www.verifika2.com",
};

// La inmobiliaria que ayuda a encontrar casa a quien lo acepta en sus avisos. No es la
// titular del portal: por eso se la nombra en la casilla y en /privacidad.
export const INMOBILIARIA = "Estudio Velazquez 2012, S.L.";

export const ACTUALIZADO = "25 de diciembre de 2026";

// Versión de la política de privacidad del portal (/privacidad) que acepta quien deja sus
// datos en un formulario propio del portal, como «Publicar». Se guarda con cada solicitud
// para saber qué texto aceptó. Cámbiala cuando cambie /privacidad (y ACTUALIZADO).
export const PRIVACIDAD_VERSION = "privacidad-portal-2026-12-25";

export function dato(valor: string) {
  return valor.trim() || "Pendiente de completar por el titular";
}

export function titularCompleto() {
  return Boolean(TITULAR.razonSocial && TITULAR.nif && TITULAR.domicilio && TITULAR.email);
}
