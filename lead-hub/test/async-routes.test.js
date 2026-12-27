import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import express from "express";
import { capturaErroresAsync, respondeErrores } from "../async-routes.js";

// Como el de PostgreSQL: el mensaje y el detalle llevan los valores de la fila.
function errorDePostgres() {
  return Object.assign(new Error("duplicate key 600000000"), { code: "23505", detail: "Key (contact)=(600000000) already exists." });
}

async function conServidor(t, declara) {
  const app = express();
  app.use(express.json());
  capturaErroresAsync(app);
  declara(app);
  app.use(respondeErrores);
  const lineas = [];
  t.mock.method(console, "error", (...args) => lineas.push(args.join(" ")));
  const servidor = app.listen(0, "127.0.0.1");
  await new Promise((ok) => servidor.once("listening", ok));
  t.after(() => servidor.close());
  return { base: `http://127.0.0.1:${servidor.address().port}`, lineas };
}

test("una ruta que falla responde 500, no para el hub y solo anota el código", async (t) => {
  const { base, lineas } = await conServidor(t, (app) => {
    app.get("/v1/personas/:contacto", async () => { throw errorDePostgres(); });
    app.post("/v1/sincrona", () => { throw errorDePostgres(); });
    app.get("/v1/bien", async (_req, res) => { res.json({ ok: true }); });
  });
  const fallida = await fetch(`${base}/v1/personas/600000000?q=600000000`);
  assert.equal(fallida.status, 500);
  assert.deepEqual(await fallida.json(), { ok: false, error: "internal_error" });
  assert.equal((await fetch(`${base}/v1/sincrona`, { method: "POST" })).status, 500);
  assert.equal((await fetch(`${base}/v1/bien`)).status, 200, "sigue atendiendo");
  assert.deepEqual(lineas, [
    "[lead-hub] request failed GET /v1/personas/:contacto 500 23505",
    "[lead-hub] request failed POST /v1/sincrona 500 23505",
  ]);
});

test("un JSON mal formado responde 400 y no se copia en el log", async (t) => {
  const { base, lineas } = await conServidor(t, (app) => app.post("/v1/leads", async (_req, res) => { res.json({ ok: true }); }));
  const res = await fetch(`${base}/v1/leads`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"contact":600000000x' });
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { ok: false, error: "invalid_request" });
  assert.doesNotMatch(lineas.join("\n"), /600000000/);
});

test("si la respuesta ya había salido, se cierra sin romper nada", async (t) => {
  const { base, lineas } = await conServidor(t, (app) => app.get("/v1/tarde", async (_req, res) => { res.json({ ok: true }); throw errorDePostgres(); }));
  assert.equal((await fetch(`${base}/v1/tarde`)).status, 200);
  assert.equal(lineas.length, 1);
});

test("server.js captura los errores antes de la primera ruta y los responde tras la última", () => {
  const source = readFileSync(new URL("../server.js", import.meta.url), "utf8");
  const captura = source.indexOf("capturaErroresAsync(app);");
  const responde = source.indexOf("app.use(respondeErrores);");
  const rutas = [...source.matchAll(/^app\.(get|post|put|patch|delete)\(/gm)].map((m) => m.index);
  assert.ok(captura > 0 && rutas.length > 0 && captura < rutas[0]);
  assert.ok(responde > rutas.at(-1));
  assert.match(source, /pool\.on\("error"/, "una conexión inactiva que se corta no puede parar el hub");
});
