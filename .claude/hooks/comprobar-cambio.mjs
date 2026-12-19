#!/usr/bin/env node
// Hook PostToolUse: tras cada edición de código, comprueba tipos y lint y devuelve los
// errores a Claude (salida 2 + stderr) para que los corrija al momento.
import { spawnSync } from "node:child_process";
import path from "node:path";

const raw = await new Promise((resolve) => {
  let data = "";
  process.stdin.on("data", (chunk) => (data += chunk));
  process.stdin.on("end", () => resolve(data));
});

let input = {};
try {
  input = JSON.parse(raw || "{}");
} catch {
  process.exit(0);
}

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const filePath = input?.tool_input?.file_path;
if (!filePath || !/\.(ts|tsx|js|mjs|cjs)$/.test(filePath)) process.exit(0);

const rel = path.relative(root, path.resolve(root, filePath));
if (rel.startsWith("..") || rel.includes("node_modules") || rel.startsWith(".next")) process.exit(0);

function run(cmd, args, cwd = root) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", timeout: 120_000 });
  return { ok: r.status === 0, out: `${r.stdout || ""}${r.stderr || ""}`.trim() };
}

const problems = [];

if (rel.startsWith(`lead-hub${path.sep}`)) {
  // El lead-hub es JavaScript sin tipos ni ESLint: al menos que el fichero sea válido.
  const check = run(process.execPath, ["--check", path.join(root, rel)]);
  if (!check.ok) problems.push(`node --check ${rel}\n${check.out}`);
} else {
  const tsc = run(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "--noEmit", "--pretty", "false"]);
  if (!tsc.ok) problems.push(`tsc --noEmit\n${tsc.out.split("\n").slice(0, 40).join("\n")}`);
  const eslint = run(process.execPath, [path.join(root, "node_modules/eslint/bin/eslint.js"), rel]);
  if (!eslint.ok) problems.push(`eslint ${rel}\n${eslint.out.split("\n").slice(0, 40).join("\n")}`);
}

if (problems.length) {
  process.stderr.write(`Comprobación tras editar ${rel}: hay errores, corrígelos antes de seguir.\n\n${problems.join("\n\n")}\n`);
  process.exit(2);
}
process.exit(0);
