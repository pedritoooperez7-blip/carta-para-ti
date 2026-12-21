#!/usr/bin/env node
/**
 * Minifica los JS del frontend → *.min.js (app, caja, qr y módulos de ruta).
 * Falla si una fuente o su salida queda sospechosamente pequeña (posible placeholder vacío).
 *
 * Uso: node scripts/minify.mjs
 * Requiere esbuild: `npx esbuild` (por defecto) o la variable ESBUILD_BIN apuntando al binario.
 */
import { statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// [fuente, salida, bytes mínimos de la fuente]
const ARCHIVOS = [
  ["docs/js/app.js", "docs/js/app.min.js", 20000],
  ["docs/js/caja.js", "docs/js/caja.min.js", 1500],
  ["docs/js/llaves.js", "docs/js/llaves.min.js", 1500],
  ["docs/js/qr.js", "docs/js/qr.min.js", 3000],
  ["docs/js/modulos/escribir.js", "docs/js/modulos/escribir.min.js", 8000],
  ["docs/js/modulos/miscartas.js", "docs/js/modulos/miscartas.min.js", 6000],
  ["docs/js/modulos/ajustes.js", "docs/js/modulos/ajustes.min.js", 3000],
  ["docs/js/modulos/ayuda.js", "docs/js/modulos/ayuda.min.js", 3000],
  ["docs/js/modulos/entregar.js", "docs/js/modulos/entregar.min.js", 3000],
  ["docs/js/modulos/recibidas.js", "docs/js/modulos/recibidas.min.js", 3000]
];

function minify([inputRel, outputRel, minFuente]) {
  const input = join(root, inputRel);
  const output = join(root, outputRel);
  const srcSize = statSync(input).size;
  if (srcSize < minFuente) {
    console.error(`ERROR: ${inputRel} es demasiado pequeño (${srcSize} bytes < ${minFuente}). ¿Placeholder vacío?`);
    process.exit(1);
  }
  const bin = process.env.ESBUILD_BIN;
  const cmd = bin || "npx";
  const args = (bin ? [] : ["--yes", "esbuild"]).concat([input, "--minify", "--outfile=" + output, "--log-level=warning"]);
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: root, shell: false });
  if (r.status !== 0) {
    console.error("esbuild falló en " + inputRel);
    process.exit(r.status || 1);
  }
  const outSize = statSync(output).size;
  if (outSize < minFuente * 0.3) {
    console.error(`ERROR: salida ${outputRel} demasiado pequeña (${outSize} bytes). Abortando.`);
    process.exit(1);
  }
  console.log(`OK ${inputRel} ${srcSize} → ${outputRel} ${outSize} bytes`);
}

ARCHIVOS.forEach(minify);
console.log("Minificación lista. Si cambias código, sube ?v= en index.html, service-worker.js y MODULOS_V/cargarQR en app.js.");
