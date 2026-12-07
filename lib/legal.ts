// Datos del titular del portal, para el aviso legal, la privacidad y el
// consentimiento. Un solo sitio: si cambia el domicilio, cambia en todas.
// Sólo datos reales que facilite el titular; lo que esté vacío se muestra como
// pendiente, nunca se rellena con un dato inventado.
export const TITULAR = {
  razonSocial: "",
  nif: "",
  domicilio: "",
  email: "",
  registro: "",
  marca: "Verifika2",
  web: "https://www.verifika2.com",
};

export const ACTUALIZADO = "7 de diciembre de 2026";

export function dato(valor: string) {
  return valor.trim() || "Pendiente de completar por el titular";
}

export function titularCompleto() {
  return Boolean(TITULAR.razonSocial && TITULAR.nif && TITULAR.domicilio && TITULAR.email);
}
