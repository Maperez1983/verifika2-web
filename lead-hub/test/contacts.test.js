import assert from "node:assert/strict";
import test from "node:test";
import { legacyContact, normalizeContact } from "../contacts.js";

test("el mismo teléfono escrito de varias maneras es el mismo contacto", () => {
  for (const escrito of ["600555666", "600 555 666", "+34 600 555 666", "0034600555666", "600-555-666", "600.55.56.66"]) {
    assert.equal(normalizeContact(escrito), "600555666", escrito);
  }
});

test("un email se compara en minúsculas y sin tocar", () => {
  assert.equal(normalizeContact("  Ana.Perez@Correo.ES "), "ana.perez@correo.es");
});

test("un teléfono extranjero no pierde su prefijo", () => {
  assert.equal(normalizeContact("+44 7700 900123"), "+447700900123");
});

test("lo guardado antes se sigue encontrando", () => {
  assert.equal(legacyContact(" 600 555 666 "), "600 555 666");
  assert.equal(normalizeContact(""), "");
});
