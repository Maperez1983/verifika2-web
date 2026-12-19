import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { requireHubToken } from "../auth.js";

function fakeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function run(middleware, authorization) {
  const req = { headers: authorization ? { authorization } : {} };
  const res = fakeRes();
  let passed = false;
  middleware(req, res, () => {
    passed = true;
  });
  return { passed, res };
}

test("sin token configurado en el hub no deja pasar a nadie", () => {
  const { passed, res } = run(requireHubToken(""), "Bearer cualquiera");
  assert.equal(passed, false);
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.error, "hub_not_configured");
});

test("sin cabecera, con otro esquema o con otro token responde 401", () => {
  const mw = requireHubToken("secreto-de-prueba");
  for (const header of [undefined, "secreto-de-prueba", "Basic secreto-de-prueba", "Bearer otro", "Bearer secreto-de-prueb", "Bearer "]) {
    const { passed, res } = run(mw, header);
    assert.equal(passed, false, String(header));
    assert.equal(res.statusCode, 401, String(header));
  }
});

test("con el token correcto deja pasar", () => {
  const { passed } = run(requireHubToken("secreto-de-prueba"), "Bearer secreto-de-prueba");
  assert.equal(passed, true);
});

// Vigila server.js: la autenticación se monta una vez delante de /v1 y ninguna ruta
// con datos queda fuera de /v1. Una ruta nueva fuera de /v1 hace fallar este test.
test("todas las rutas del hub están detrás de la autenticación común", () => {
  const source = readFileSync(new URL("../server.js", import.meta.url), "utf8");
  const guard = source.indexOf('app.use("/v1", requireHubToken(HUB_TOKEN))');
  assert.ok(guard > 0, "server.js debe montar requireHubToken delante de /v1");

  const publicas = new Set(["/healthz", "/readyz"]);
  const rutas = [...source.matchAll(/app\.(get|post|put|patch|delete|all|use)\(\s*["'`]([^"'`]+)["'`]/g)];
  assert.ok(rutas.length > 30, "no se han encontrado las rutas de server.js");

  for (const ruta of rutas) {
    const [, metodo, path] = ruta;
    if (metodo === "use" && path === "/v1") continue;
    if (publicas.has(path)) continue;
    assert.ok(path.startsWith("/v1/"), `${metodo.toUpperCase()} ${path} está fuera de /v1 y no pasa por la autenticación`);
    assert.ok(ruta.index > guard, `${metodo.toUpperCase()} ${path} se registra antes que la autenticación`);
  }

  const routers = source.match(/express\.Router\(/g) || [];
  assert.equal(routers.length, 0, "si se añade un Router, amplía este test para cubrirlo");
});
