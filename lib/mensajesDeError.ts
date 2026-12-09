/* Los códigos que devuelven las rutas (`?error=missing_listing_id`), en castellano.
 * Lo que no está en la lista se enseña como detalle técnico, que al admin le sirve. */
const MENSAJES: Record<string, string> = {
  invalid_form: "El formulario ha llegado incompleto. Vuelve a intentarlo.",
  missing_contact: "Falta un teléfono o un email.",
  missing_lead_id: "Falta indicar qué solicitud es.",
  missing_listing_id: "Falta indicar el inmueble.",
  missing_listing_ids: "Elige al menos un inmueble.",
  missing_confirmation: "Marca la casilla de confirmación para seguir.",
  missing_service_fields: "Faltan datos del servicio: tipo, inmueble y comprador.",
  hub_failed: "El CRM no ha respondido. Inténtalo en unos minutos.",
  hub_not_configured: "El portal no está conectado con el CRM.",
};

export function explicaElError(codigo: string): string {
  const limpio = String(codigo || "").trim();
  if (!limpio) return "";
  if (MENSAJES[limpio]) return MENSAJES[limpio];
  const [base, ...resto] = limpio.split(":");
  if (MENSAJES[base]) return `${MENSAJES[base]} (detalle: ${resto.join(":") || base})`;
  return `No se ha podido completar (detalle: ${limpio})`;
}
