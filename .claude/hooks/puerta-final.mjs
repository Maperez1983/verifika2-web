#!/usr/bin/env node
// Hook Stop: puerta final. Claude no puede dar el trabajo por terminado mientras haya
// cambios de código sin pasar tipos, lint y pruebas. Si algo falla, sale con código 2
// y los errores vuelven a Claude para que los corrija.
//
// - Solo actúa si hay cambios de código (sin commit, o commits que no están en main).
// - Máximo 4 bloqueos seguidos por sesión: después deja parar y pide que se explique
//   al usuario qué sigue fallando, para no entrar en un bucle sin fin.
// - Avisa si se han tocado pruebas que ya existían: una prueba se cambia porque cambia
//   el comportamiento, nunca para que pase.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const MAX_BLOQUEOS = 4;
const CODIGO = /\.(ts|tsx|js|mjs|cjs|json|css)$/;
const PRUEBAS = /^(scripts\/qa-smoke\.mjs|lead-hub\/test\/.+)$/;

const raw = await new Promise((resolve) => {
  let data = "";
  process.stdin.on("data", (chunk) => (data += chunk));
  process.stdin.on("end", () => resolve(data));
});
let input = {};
try {
  input = JSON.parse(raw || "{}");
} catch {}

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();

function run(cmd, args, { cwd = root, env = {}, timeout = 300_000 } = {}) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", timeout, env: { ...process.env, ...env } });
  return { ok: r.status === 0, out: `${r.stdout || ""}${r.stderr || ""}`.trim() };
}

function git(args) {
  const r = run("git", args);
  return r.ok ? r.out.split("\n").map((l) => l.trim()).filter(Boolean) : [];
}

// Ficheros cambiados: sin commit, sin seguimiento y commits de la rama que no están en main.
const base = git(["merge-base", "HEAD", "origin/main"])[0];
const cambiados = new Set([
  ...git(["diff", "--name-only", "HEAD"]),
  ...git(["ls-files", "--others", "--exclude-standard"]),
  ...(base ? git(["diff", "--name-only", `${base}...HEAD`]) : []),
]);
const codigo = [...cambiados].filter((f) => CODIGO.test(f) && !f.includes("node_modules"));
if (codigo.length === 0) process.exit(0);

// Contador de bloqueos por sesión, fuera del repo.
const estadoDir = path.join(os.tmpdir(), "verifika2-puerta-final");
mkdirSync(estadoDir, { recursive: true });
const estadoFile = path.join(estadoDir, `${String(input.session_id || "sin-sesion").replace(/[^\w-]/g, "")}.json`);
let bloqueos = 0;
try {
  bloqueos = JSON.parse(readFileSync(estadoFile, "utf8")).bloqueos || 0;
} catch {}

const tocaPortal = codigo.some((f) => !f.startsWith("lead-hub/"));
const tocaHub = codigo.some((f) => f.startsWith("lead-hub/"));
const tocaPaginas = codigo.some((f) => /^(app|components|lib|proxy\.ts|next\.config|scripts\/qa-smoke)/.test(f));
const fallos = [];

if (tocaPortal) {
  if (!existsSync(path.join(root, "node_modules"))) {
    fallos.push("Faltan las dependencias del portal: ejecuta `npm ci` y vuelve a comprobar.");
  } else {
    const tsc = run(process.execPath, ["node_modules/typescript/bin/tsc", "--noEmit", "--pretty", "false"]);
    if (!tsc.ok) fallos.push(`npx tsc --noEmit\n${tsc.out.split("\n").slice(0, 30).join("\n")}`);
    const lint = run(process.execPath, ["node_modules/eslint/bin/eslint.js"]);
    if (!lint.ok) fallos.push(`npm run lint\n${lint.out.split("\n").slice(0, 30).join("\n")}`);
    // La prueba de extremo a extremo tarda ~25 s: solo si cambian páginas, rutas o la propia prueba.
    if (tsc.ok && lint.ok && tocaPaginas) {
      const qa = run(process.execPath, ["scripts/qa-smoke.mjs"], { timeout: 600_000 });
      if (!qa.ok) fallos.push(`npm run test:qa\n${qa.out.split("\n").filter((l) => !/^[├└┌│ ]/.test(l)).slice(-25).join("\n")}`);
    }
  }
}

if (tocaHub) {
  const hub = path.join(root, "lead-hub");
  if (!existsSync(path.join(hub, "node_modules"))) {
    fallos.push("Faltan las dependencias del lead-hub: ejecuta `cd lead-hub && npm ci` y vuelve a comprobar.");
  } else {
    const tests = run("npm", ["test"], { cwd: hub });
    if (!tests.ok) fallos.push(`cd lead-hub && npm test\n${tests.out.split("\n").filter((l) => /not ok|error|# (pass|fail)/i.test(l)).slice(0, 30).join("\n")}`);
  }
}

// Pruebas existentes modificadas (no las nuevas).
const pruebasTocadas = [...cambiados].filter((f) => PRUEBAS.test(f) && run("git", ["cat-file", "-e", `${base || "HEAD"}:${f}`]).ok);
const avisoPruebas = pruebasTocadas.length
  ? `\nAviso: has modificado pruebas que ya existían (${pruebasTocadas.join(", ")}). Explica en el PR por qué; nunca se cambia una prueba solo para que pase.\n`
  : "";

if (fallos.length === 0) {
  writeFileSync(estadoFile, JSON.stringify({ bloqueos: 0 }));
  if (avisoPruebas) process.stderr.write(avisoPruebas);
  process.exit(0);
}

bloqueos += 1;
writeFileSync(estadoFile, JSON.stringify({ bloqueos }));
if (bloqueos > MAX_BLOQUEOS) {
  writeFileSync(estadoFile, JSON.stringify({ bloqueos: 0 }));
  process.stderr.write(`Puerta final: tras ${MAX_BLOQUEOS} intentos sigue fallando. Te dejo parar, pero dile al usuario exactamente qué falla y no des el trabajo por terminado.\n\n${fallos.join("\n\n")}\n`);
  process.exit(0);
}
process.stderr.write(`Puerta final (intento ${bloqueos} de ${MAX_BLOQUEOS}): aún no puedes dar el trabajo por terminado. Corrige esto y vuelve a comprobar:\n\n${fallos.join("\n\n")}\n${avisoPruebas}`);
process.exit(2);
