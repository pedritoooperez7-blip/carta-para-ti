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
  "js/modulos/ajustes.min.js": 3000,
  "js/modulos/ayuda.min.js": 3000,
  "js/modulos/entregar.min.js": 3000,
  "js/modulos/recibidas.min.js": 3000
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
  assert.match(leer("js/modulos/ayuda.min.js"), /vistaAyuda/);
  assert.match(leer("js/modulos/entregar.min.js"), /abrirModal/);
  assert.match(leer("js/modulos/recibidas.min.js"), /vistaRecibidas/);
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
  for (const m of ["escribir", "miscartas", "ajustes", "ayuda", "entregar", "recibidas"]) {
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

test("tema claro: tema.js en <head> y precacheado, variables CSS y selector en Ajustes", () => {
  const html = leer("index.html");
  const sw = leer("service-worker.js");
  const css = leer("css/app.css");
  const app = leer("js/app.js");
  const tema = leer("js/tema.js");
  const v = /app\.min\.js\?v=(\d+)/.exec(html)[1];
  // tema.js se carga antes de la hoja de estilos (sin parpadeo) y el SW lo precachea con la misma versión
  assert.ok(html.indexOf("js/tema.js?v=" + v) > -1, "index.html no carga tema.js con la versión actual");
  assert.ok(html.indexOf("js/tema.js") < html.indexOf("css/app.css"), "tema.js debe ir antes del CSS");
  assert.match(sw, new RegExp("/js/tema\\.js\\?v=" + v));
  // la preferencia y los valores permitidos
  for (const src of [tema, app]) {
    assert.match(src, /carta-tema/);
    assert.match(src, /prefers-color-scheme: light/);
  }
  assert.match(app, /tema-claro/);
  // CSS: variables del tema claro, sin romper el oscuro ni el modo ahorro
  assert.match(css, /html\[data-tema="claro"\],\s*body\.tema-claro\s*\{/);
  assert.match(css, /color-scheme: light/);
  assert.match(css, /body\.modo-ahorro \*/);
  // Ajustes: control para cambiar entre «Tema oscuro» y «Tema claro» (en el .js y en el .min.js)
  for (const f of ["js/modulos/ajustes.js", "js/modulos/ajustes.min.js"]) {
    const a = leer(f);
    assert.match(a, /Tema oscuro/);
    assert.match(a, /Tema claro/);
  }
  assert.match(leer("js/app.min.js"), /tema-claro/);
});

test("página de ayuda: ruta #/ayuda con módulo propio, secciones obligatorias, enlaces y estilos", () => {
  const app = leer("js/app.js");
  const ayuda = leer("js/modulos/ayuda.js");
  const ajustes = leer("js/modulos/ajustes.js");
  const css = leer("css/app.css");
  // ruta de carga diferida y pública (sin protegida) hacia el módulo nuevo
  assert.match(app, /r === "\/ayuda"\) p = cargarModulo\("ayuda"\)\.then\(function \(m\) \{ return m\.vistaAyuda\(\); \}\)/);
  assert.ok(!/protegida\(m\.vistaAyuda\)/.test(app), "la ayuda debe ser pública");
  // ya no vive en ajustes
  assert.ok(!/vistaAyuda/.test(ajustes), "ajustes.js todavía tiene vistaAyuda");
  // enlace en el menú (con sesión y sin ella) y desde Ajustes
  assert.ok(app.includes('["/ajustes", "Ajustes"], ["/ayuda", "Ayuda"]]'), "falta Ayuda en el menú con sesión");
  assert.ok(app.includes('["/registro", "Registro"], ["/ayuda", "Ayuda"]]'), "falta Ayuda en el menú sin sesión");
  assert.ok(ajustes.includes('href="#/ayuda"') || ajustes.includes('href=\\"#/ayuda\\"'), "Ajustes no enlaza a la ayuda");
  // las 7 secciones obligatorias
  for (const t of [
    "¿Qué es esta app?", "La llave es lo más importante", "Cómo compartir", "Si se corta el internet",
    "Modo ahorro", "Sin recuperación de contraseña", "Preguntas frecuentes"
  ]) assert.ok(ayuda.includes(t), "falta la sección: " + t);
  for (const t of ["¿Puedo editar una carta ya enviada?", "¿Qué pasa si borro mi cuenta?", "¿Las fotos van cifradas?"]) {
    assert.ok(ayuda.includes(t), "falta la pregunta: " + t);
  }
  // volver y reportar un problema
  assert.match(ayuda, /Volver al inicio/);
  assert.match(ayuda, /Reportar un problema/);
  assert.match(ayuda, /core\.abrirReporte/);
  // estilos propios con variables (sirven en ambos temas)
  assert.match(css, /\.pantalla-ayuda/);
  assert.match(css, /\.nav\.nav-denso/);
  // el módulo sale del precache obligatorio: va con los opcionales (no se descarga en ahorro)
  const sw = leer("service-worker.js");
  const lazy = /const LAZY_URLS = \[([\s\S]*?)\];/.exec(sw)[1];
  assert.match(lazy, /modulos\/ayuda\.min\.js/);
  const shell = /const SHELL_URLS = \[([\s\S]*?)\];/.exec(sw)[1];
  assert.ok(!/ayuda/.test(shell));
});

test("entrega interna (Fase 1): menú, ruta, botón post-creación, módulos opcionales y PATCH en CORS", () => {
  const app = leer("js/app.js");
  const escribir = leer("js/modulos/escribir.js");
  const miscartas = leer("js/modulos/miscartas.js");
  const sw = leer("service-worker.js");
  const css = leer("css/app.css");
  const index = readFileSync(join(docs, "..", "server", "src", "index.js"), "utf8");
  // menú (con sesión): «Recibidas» entre «Mis cartas» y «Ajustes»; el Panel de admin va justo antes de «Ajustes»
  assert.ok(app.includes('["/mis-cartas", "Mis cartas"], ["/recibidas", "Recibidas"], ["/ajustes", "Ajustes"]'), "falta Recibidas en el menú");
  assert.match(app, /items\.splice\(4, 0, \["\/panel", "Panel"\]\)/);
  // ruta protegida con carga diferida; el módulo de envío se expone vía CartaCore.cargarModulo
  assert.match(app, /r === "\/recibidas"\) p = cargarModulo\("recibidas"\)\.then\(function \(m\) \{ return protegida\(m\.vistaRecibidas\)\(\); \}\)/);
  assert.match(app, /cargarModulo: cargarModulo,/);
  // botón en la pantalla post-creación (y en Mis cartas) que abre el modal sin tocar enlace + llave
  assert.match(escribir, /id="enviar-usuario">Enviar a un usuario de Carta para ti</);
  assert.match(escribir, /cargarModulo\("entregar"\)/);
  assert.match(escribir, /btn-copiar-enlace/);
  assert.match(escribir, /btn-copiar-llave/);
  assert.match(miscartas, /btn-enviar-usuario/);
  // los módulos nuevos van con los opcionales del service worker (no se descargan en modo ahorro)
  const lazy = /const LAZY_URLS = \[([\s\S]*?)\];/.exec(sw)[1];
  const shell = /const SHELL_URLS = \[([\s\S]*?)\];/.exec(sw)[1];
  for (const m of ["entregar", "recibidas"]) {
    assert.match(lazy, new RegExp("modulos/" + m + "\\.min\\.js"));
    assert.ok(!new RegExp(m).test(shell));
  }
  // sin PATCH en Access-Control-Allow-Methods, el navegador bloquea PATCH /api/entregas/:id entre orígenes
  assert.match(index, /Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS"/);
  assert.match(index, /montarEntregas\(app, \{ auth, wrap \}\)/);
  // estilos propios y menú compacto con 6/7 enlaces
  assert.match(css, /\.ent-resultados/);
  assert.match(css, /\.nav\.nav-muy-denso/);
  // el modal no usa innerHTML con datos del servidor para los nombres de usuario
  const entregar = leer("js/modulos/entregar.js");
  assert.match(entregar, /b\.textContent = u\.usuario/);
});
