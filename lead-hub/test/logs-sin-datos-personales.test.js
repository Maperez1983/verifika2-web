import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Vigila server.js, como auth-routes.test.js: los logs de Render los lee cualquiera con
// acceso al servicio y no se borran con los datos de la persona, así que ahí no va su contacto.
const source = readFileSync(new URL("../server.js", import.meta.url), "utf8");

// Recorta POST /v1/leads, que es por donde entran el contacto, el nombre y la nota.
const inicio = source.indexOf('app.post("/v1/leads"');
const rutaLeads = source.slice(inicio, source.indexOf("\n});", inicio));
const logs = [...rutaLeads.matchAll(/console\.\w+\(([\s\S]*?)\);/g)].map((m) => m[1]);

test("el alta de una solicitud no escribe datos personales en el log", () => {
  assert.ok(inicio > 0 && logs.length > 0, "no se han encontrado los logs de POST /v1/leads");
  for (const log of logs) {
    assert.doesNotMatch(log, /contact|name\b(?!\s*\|\|)|note|email|phone|payload|req\.|envelope|leadRow(?!\.id\b)/i, log);
  }
});

test("los fallos del alta se registran con su código, no con el error entero", () => {
  // Un error de PostgreSQL lleva en `detail` los valores de la fila, contacto incluido.
  for (const log of logs) assert.doesNotMatch(log, /,\s*(error|failure)\s*,?\s*$|\$\{(error|failure)\}|\.(message|detail|where|stack)\b|String\(/, log);
});
