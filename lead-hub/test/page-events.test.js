import assert from "node:assert/strict";
import test from "node:test";
import { isCountable, normalizePath, normalizeSource } from "../page-events.js";

test("la ruta se guarda sin consulta, sin fragmento y sin barra final", () => {
  assert.equal(normalizePath("/inmuebles/abc?utm_source=instagram#fotos"), "/inmuebles/abc");
  assert.equal(normalizePath("/inmuebles/"), "/inmuebles");
  assert.equal(normalizePath("/"), "/");
});

test("una ruta que no es de esta web no se guarda", () => {
  for (const v of ["https://otra.com/x", "//otra.com", "inmuebles", "", null, 3]) {
    assert.equal(normalizePath(v), "", String(v));
  }
});

test("la ruta no puede crecer sin límite", () => {
  assert.equal(normalizePath("/" + "a".repeat(500)).length, 200);
});

test("la fuente sale del utm o del dominio de procedencia", () => {
  assert.equal(normalizeSource({ utm: "Instagram" }), "instagram");
  assert.equal(normalizeSource({ referrerHost: "l.instagram.com" }), "instagram");
  assert.equal(normalizeSource({ referrerHost: "www.google.es" }), "google");
  assert.equal(normalizeSource({ referrerHost: "www.verifika2.com", siteHost: "www.verifika2.com" }), "directo");
  assert.equal(normalizeSource({}), "directo");
  assert.equal(normalizeSource({ referrerHost: "blog.cualquiera.net" }), "otra web");
});

test("las páginas privadas no cuentan como visita", () => {
  assert.equal(isCountable("/admin/leads"), false);
  assert.equal(isCountable("/comprador"), false);
  assert.equal(isCountable("/inmuebles/abc"), true);
  assert.equal(isCountable("/"), true);
});
