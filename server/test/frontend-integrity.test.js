import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const docs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "docs");
const leer = (rel) => readFileSync(join(docs, rel), "utf8");

const MIN = {
  "js/app.min.js": 20000,
  "js/caja.min.js": 1500,
  "js/qr.min.js": 3000,
  "js/modulos/escribir.min.js": 8000,
  "js/modulos/miscartas.min.js": 6000,
  "js/modulos/ajustes.min.js": 3000
};

test("los bundles minificados existen y no son placeholders", () => {
  for (const [rel, minimo] of Object.entries(MIN)) {
    assert.ok(existsSync(join(docs, rel)), `${rel} no existe (¿corriste npm run minify?)`);
    assert.ok(statSync(join(docs, rel)).size >= minimo, `${rel} es demasiado pequeño`);
  }
});

test("los bundles contienen su código actual (min.js al día con la fuente)", () => {
  assert.match(leer("js/modulos/escribir.min.js"), /vistaEscribir/);
  assert.match(leer("js/modulos/miscartas.min.js"), /vistaMisCartas/);
  assert.match(leer("js/modulos/ajustes.min.js"), /vistaAjustes/);
  assert.match(leer("js/qr.min.js"), /QRLlave/);
  assert.match(leer("js/app.min.js"), /CartaCore/);
});

test("app.js ya no contiene las vistas movidas a módulos", () => {
  const app = leer("js/app.js");
  for (const f of ["vistaEscribir", "vistaMisCartas", "vistaAjustes", "vistaPanel", "vistaAyuda"]) {
    assert.ok(!new RegExp("function " + f + "\\(").test(app), `${f} sigue en app.js`);
  }
});

test("la versión ?v= coincide entre index.html, service worker y el cargador de módulos", () => {
  const html = leer("index.html");
  const sw = leer("service-worker.js");
  const app = leer("js/app.js");
  const vApp = /app\.min\.js\?v=(\d+)/.exec(html)[1];
  assert.match(sw, new RegExp("app\\.min\\.js\\?v=" + vApp));
  assert.match(sw, new RegExp('CACHE_PREFIX \\+ "v' + vApp + '"'));
  assert.match(app, new RegExp('MODULOS_V = "' + vApp + '"'));
  assert.match(leer("js/modulos/escribir.js"), new RegExp("qr\\.min\\.js\\?v=" + vApp));
  for (const m of ["escribir", "miscartas", "ajustes"]) {
    assert.match(sw, new RegExp("modulos/" + m + "\\.min\\.js\\?v=" + vApp), `SW no precachea ${m}`);
  }
});

test("el manifest usa rutas de la raíz del host (no /carta-para-ti/)", () => {
  const m = JSON.parse(leer("assets/site.webmanifest"));
  assert.ok(!JSON.stringify(m).includes("/carta-para-ti/"));
  assert.equal(m.scope, "/");
  // Rutas relativas se resuelven contra /assets/ (donde vive el manifest): start_url y scope deben ser absolutos.
  assert.equal(m.start_url, "/");
});
