/* Aplica el tema (oscuro/claro) antes de que el navegador pinte, para evitar el parpadeo.
 * Debe cargarse síncrono en <head>, después del <meta name="theme-color">. Es pequeño a propósito.
 * Preferencia: localStorage "carta-tema" ("oscuro" | "claro"); si no existe, prefers-color-scheme.
 * app.js repite la misma lógica (por si este archivo no cargara) y pone la clase tema-claro en <body>. */
(function () {
  "use strict";
  var t = null;
  try { t = localStorage.getItem("carta-tema"); } catch (e) {}
  if (t !== "claro" && t !== "oscuro") {
    try { t = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "claro" : "oscuro"; }
    catch (e) { t = "oscuro"; }
  }
  document.documentElement.setAttribute("data-tema", t);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t === "claro" ? "#f7ece0" : "#0f070c");
})();
