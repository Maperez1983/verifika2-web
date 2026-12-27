// Aviso de una solicitud nueva para Slack. Sin nombre, contacto ni página de origen: ahí no
// van datos personales (regla 2 de CLAUDE.md). Con el número se abre en el panel.
export function avisoDeSolicitud(lead) {
  const inmueble = lead.listing_title ? `${lead.listing_title} (${lead.listing_city || "—"})` : "Sin inmueble";
  return [`Nueva solicitud (${lead.intent}) · ${lead.persona}`, `Solicitud n.º ${lead.id}`, `Inmueble: ${inmueble}`].join("\n");
}
