import assert from "node:assert/strict";
import test from "node:test";
import { avisoDeSolicitud } from "../slack-aviso.js";

test("el aviso de Slack no lleva datos personales", () => {
  const lead = {
    id: 123, intent: "visita", persona: "comprador", listing_title: "Piso en el centro", listing_city: "Málaga",
    contact: "600000000", name: "Nombre Inventado", note: "Llamar a ana@example.test", source_href: "https://example.test/?email=ana@example.test",
  };
  assert.equal(avisoDeSolicitud(lead), "Nueva solicitud (visita) · comprador\nSolicitud n.º 123\nInmueble: Piso en el centro (Málaga)");
  assert.match(avisoDeSolicitud({ ...lead, listing_title: null }), /Sin inmueble/);
});
