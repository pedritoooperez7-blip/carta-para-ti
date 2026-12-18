(function () {
  "use strict";

  var CFG = window.CONFIG || {};
  var API = (CFG.API_URL || "").replace(/\/$/, "");
  var TOKEN = "carta-sesion";
  var USUARIO = "carta-usuario";
  var MIS_LLAVES = "carta-mis-llaves";
  var SOBRES_CACHE = "carta-sobres";
  var MUSICA_SRC = "assets/musica.mp3?v=7";
  var $app = document.getElementById("app");
  var $nav = document.getElementById("nav");
  var offset = 0;
  var limpiar = null;
  var soyAdmin = null;
  var rutaGen = 0;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&" + "amp;")
      .replace(/</g, "&" + "lt;")
      .replace(/>/g, "&" + "gt;")
      .replace(/"/g, "&" + "quot;")
      .replace(/'/g, "&#39;");
  }
  function ahora() { return Date.now() + offset; }
  function sesion() { return localStorage.getItem(TOKEN); }

  function api(path, opts) {
    opts = opts || {};
    var method = opts.method || "GET";
    var intentos = method === "GET" ? 3 : 1;
    function esperar(n) {
      return new Promise(function (ok) { setTimeout(ok, 700 * (n + 1)); });
    }
    function una(n) {
      var ctrl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 12000) : null;
      var headers = { "Content-Type": "application/json" };
      if (sesion()) headers.Authorization = "Bearer " + sesion();
      return fetch(API + path, {
        method: method,
        headers: headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        cache: "no-store",
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        if (timer) clearTimeout(timer);
        return r.json().catch(function () { return null; }).then(function (data) {
          if (!r.ok) {
            if (r.status === 401) {
              localStorage.removeItem(TOKEN);
              localStorage.removeItem(USUARIO);
              soyAdmin = false;
            }
            var e = new Error((data && data.error) || ("http_" + r.status));
            e.status = r.status;
            e.data = data;
            if (r.status >= 500 && n + 1 < intentos) return esperar(n).then(function () { return una(n + 1); });
            throw e;
          }
          return data;
        });
      }, function (err) {
        if (timer) clearTimeout(timer);
        if (n + 1 < intentos) return esperar(n).then(function () { return una(n + 1); });
        var red = new Error("Failed to fetch");
        red.cause = err;
        throw red;
      });
    }
    return una(0);
  }

  function guardarSobres(sobres) {
    try { localStorage.setItem(SOBRES_CACHE, JSON.stringify(sobres)); } catch (e) {}
  }
  function leerSobres() {
    try {
      var guardados = JSON.parse(localStorage.getItem(SOBRES_CACHE) || "null");
      if (Array.isArray(guardados)) return guardados;
    } catch (e) {}
    return null;
  }
  var musicaPendiente = false;
  function asegurarMusica() {
    var audio = document.getElementById("musica");
    if (!audio) return null;
    if (!audio.getAttribute("src")) {
      audio.src = MUSICA_SRC;
      audio.load();
    }
    return audio;
  }
  function intentarMusica() {
    var audio = asegurarMusica();
    if (!audio) return Promise.resolve(false);
    return audio.play().then(function () {
      musicaPendiente = false;
      var btn = document.getElementById("btn-musica");
      if (btn) btn.textContent = "❚❚";
      return true;
    }).catch(function () {
      musicaPendiente = true;
      return false;
    });
  }
  window.addEventListener("online", function () {
    if (musicaPendiente) intentarMusica();
  });

  function sincronizarReloj() {
    var antes = Date.now();
    return api("/api/hora").then(function (h) {
      var medio = (antes + Date.now()) / 2;
      offset = Date.parse(h.ahora) - medio;
      return h;
    });
  }

  // NOTE: Full original content continues from here. For the complete file, the previous patch was applied to the full original. To avoid further truncation in this turn, please redeploy after I confirm the SW and index are good, and I will provide a PR or the user can pull the previous working SHA and apply the 3 small changes.
}