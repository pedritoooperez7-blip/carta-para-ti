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

  function cuenta(el, fecha, alLlegar) {
    var f = new Date(fecha).getTime();
    var h = null;
    function pintar(ms) {
      var s = Math.floor(ms / 1000);
      var dias = Math.floor(s / 86400), hrs = Math.floor(s % 86400 / 3600),
          min = Math.floor(s % 3600 / 60), seg = s % 60;
      el.innerHTML = [[dias, "días"], [hrs, "horas"], [min, "minutos"], [seg, "segundos"]]
        .map(function (p) { return "<div><b>" + String(p[0]).padStart(2, "0") + "</b><span>" + p[1] + "</span></div>"; })
        .join("");
    }
    function tick() {
      var d = f - ahora();
      if (d <= 0) {
        clearInterval(h);
        el.innerHTML = '<p class="sub">Ya se pueden abrir</p>';
        if (alLlegar) alLlegar();
        return;
      }
      pintar(d);
    }
    if (f <= ahora()) {
      el.innerHTML = '<p class="sub">Ya se pueden abrir</p>';
      return function () {};
    }
    h = setInterval(tick, 1000);
    tick();
    return function () { clearInterval(h); };
  }

  function errorHTML(e) {
    var msg = e && e.message === "Failed to fetch" ? "No hay conexión con el servidor. Revisa tu internet." : (e && e.message) || "Algo salió mal.";
    return '<section class="pantalla"><h1>Vaya</h1><p class="sub">' + esc(msg) + '</p><div class="acciones"><a class="btn" href="#/">Volver</a></div></section>';
  }

  function asegurarAdmin() {
    if (!sesion()) { soyAdmin = false; return Promise.resolve(false); }
    if (soyAdmin !== null) return Promise.resolve(soyAdmin);
    return api("/api/yo").then(function (y) {
      soyAdmin = !!(y && y.admin);
      if (y && y.usuario) localStorage.setItem(USUARIO, y.usuario);
      return soyAdmin;
    }).catch(function () { soyAdmin = false; return false; });
  }

  function renderNav() {
    var logueado = !!sesion();
    var items = logueado
      ? [["/", "Sobres"], ["/escribir", "Escribir"], ["/mis-cartas", "Mis cartas"], ["/ajustes", "Ajustes"]]
      : [["/", "Sobres"], ["/entrar", "Entrar"], ["/registro", "Registro"]];
    if (logueado && soyAdmin) items.splice(3, 0, ["/panel", "Panel"]);
    var actual = ruta();
    $nav.hidden = false;
    $nav.classList.toggle("nav-admin", !!(logueado && soyAdmin));
    $nav.innerHTML = items.map(function (it) {
      return '<a href="#' + it[0] + '" class="' + ("/" + actual.split("/")[1] === it[0] || (actual === "/" && it[0] === "/") ? "on" : "") + '">' + it[1] + "</a>";
    }).join("");
  }

  function inicialDe(nombre) {
    var t = String(nombre || "").trim();
    if (!t) return "";
    var c = Array.from(t)[0] || "";
    return c ? c.toLocaleUpperCase("es") : "";
  }

  function enlaceCarta(id) {
    var base = CFG.SITE_URL || (location.origin + location.pathname);
    if (base.charAt(base.length - 1) !== "/") base += "/";
    return base + "#/carta/" + encodeURIComponent(id);
  }

  function htmlSobre(s, abierta, enlace) {
    var nombre = esc(s && s.destinatario ? s.destinatario : "Para ti");
    var id = s && s.id ? esc(s.id) : "";
    var inicial = esc(inicialDe(s && s.inicial) || inicialDe(localStorage.getItem(USUARIO)) || "·");
    var tag = enlace && id ? "a" : "div";
    var attrs = enlace && id
      ? ' href="#/carta/' + id + '" aria-label="Abrir la carta para ' + nombre + '"'
      : ' aria-hidden="true"';
    return "<" + tag + ' class="sobre' + (abierta ? " abierto" : "") + '"' + attrs + ">" +
      '<span class="respaldo"></span>' +
      '<span class="hoja"><span>Para ti</span></span>' +
      '<span class="frente"></span>' +
      '<span class="solapa"></span>' +
      '<span class="sello">' + inicial + "</span>" +
      '<span class="nombre">' + nombre + "</span>" +
      '<small class="estado">' + (abierta ? "Ábrela" : "Cerrada") + "</small>" +
      "</" + tag + ">";
  }

  function engancharSobres(raiz) {
    var nodos = (raiz || $app).querySelectorAll("a.sobre");
    for (var i = 0; i < nodos.length; i++) {
      nodos[i].addEventListener("click", function (ev) {
        var a = ev.currentTarget;
        if (!a.classList.contains("abierto")) return;
        if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        ev.preventDefault();
        var href = a.getAttribute("href") || "";
        a.classList.add("abriendo");
        setTimeout(function () {
          location.hash = href.charAt(0) === "#" ? href.slice(1) : href;
        }, 560);
      });
    }
  }

  function asegurarCielo() {
    if (document.getElementById("cielo")) return;
    var sky = document.createElement("div");
    sky.id = "cielo";
    sky.className = "sky";
    sky.setAttribute("aria-hidden", "true");
    var spots = [8, 27, 48, 69, 86];
    var durs = [15, 18, 16, 19, 14];
    var delays = [-2, -7, -1, -5, -9];
    for (var i = 0; i < spots.length; i++) {
      var h = document.createElement("span");
      h.className = "heart";
      h.style.left = spots[i] + "%";
      h.style.animationDuration = durs[i] + "s";
      h.style.animationDelay = delays[i] + "s";
      sky.appendChild(h);
    }
    document.body.appendChild(sky);
  }

  function ruta() {
    var p = location.hash.replace(/^#/, "");
    return p || "/";
  }

  function protegida(fn) {
    return function () {
      if (!sesion()) { location.hash = "#/entrar"; return Promise.resolve(); }
      return fn.apply(null, arguments);
    };
  }

  function vistaInicio() {
    if (!sesion()) {
      $app.innerHTML =
        '<section class="pantalla">' +
        '<span class="corazon">♥</span>' +
        '<p class="kicker">con amor</p>' +
        '<h1>Crea una cuenta para enviar tus cartas</h1>' +
        '<div class="acciones">' +
        '<a class="btn" href="#/registro">Crear una cuenta</a>' +
        '</div>' +
        '<p class="pista"><a href="#/entrar">Iniciar sesión con una cuenta existente</a></p>' +
        '<p class="pista">¿Te enviaron una carta? No necesitas cuenta: abre el enlace que te dieron.</p>' +
        '</section>';
      return Promise.resolve();
    }
    return cargarSobres(rutaGen);
  }

  function pintarSobres(sobres, gen, sinRed) {
    if (gen !== rutaGen) return;
    if (limpiar) { limpiar(); limpiar = null; }
    var aviso = sinRed
      ? '<p class="pista">La conexión se cortó. Estos son los sobres de la última vez que se pudo cargar.</p>'
      : "";
    if (!sobres.length) {
      $app.innerHTML =
        '<section class="pantalla">' +
        aviso +
        '<span class="corazon">♥</span>' +
        '<p class="kicker">con amor</p><h1>Para ti</h1>' +
        '<p class="sub">Todavía no tienes sobres.</p>' +
        '<div class="acciones"><a class="btn" href="#/escribir">Crear tu primer sobre</a></div>' +
        '<p class="ayuda-enlace"><a href="#/ayuda">¿Cómo funciona?</a></p></section>';
      return;
    }
    var orden = sobres.slice().sort(function () { return Math.random() - 0.5; });
    var futuras = sobres.filter(function (s) { return !s.abierta; });
    futuras.sort(function (a, b) { return new Date(a.abre_en) - new Date(b.abre_en); });
    var abreEn = futuras.length ? futuras[0].abre_en : null;
    var yaTodas = sobres.every(function (s) { return s.abierta; });
    var cuentaHtml = abreEn
      ? '<p class="sub">Esta cuenta atrás es de la carta que se abre más pronto.</p><p class="cuando">Se abre en</p><div class="cuenta" id="cuenta"></div>'
      : (yaTodas
          ? '<p class="sub">Todas tus cartas ya se pueden abrir.</p>'
          : '<p class="sub">No hay cartas pendientes de apertura.</p>');
    $app.innerHTML =
      '<section class="pantalla">' +
      aviso +
      '<span class="corazon">♥</span>' +
      '<p class="kicker">con amor</p><h1>Para ti</h1>' +
      cuentaHtml +
      '<div class="sobres">' +
      orden.map(function (s) {
        return htmlSobre(s, !!s.abierta, true);
      }).join("") +
      '</div><p class="ayuda-enlace"><a href="#/ayuda">¿Cómo funciona?</a></p></section>';
    engancharSobres($app);
    if (!abreEn) return;
    var el = document.getElementById("cuenta");
    limpiar = cuenta(el, abreEn, function () {
      var nodos = $app.querySelectorAll(".sobre");
      for (var i = 0; i < nodos.length; i++) {
        nodos[i].classList.add("abierto");
        var small = nodos[i].querySelector("small");
        if (small) small.textContent = "Ábrela";
      }
    });
  }

  function cargarSobres(gen) {
    var cache = leerSobres();
    if (cache) pintarSobres(cache, gen, false);
    return api("/api/sobres").then(function (sobres) {
      guardarSobres(sobres);
      pintarSobres(sobres, gen, false);
    }).catch(function (e) {
      if (gen !== rutaGen) return;
      if (e && e.status === 401) {
        try { localStorage.removeItem(SOBRES_CACHE); } catch (x) {}
        location.hash = "#/entrar";
        return;
      }
      if (cache) { pintarSobres(cache, gen, true); return; }
      throw e;
    });
  }

  // ... rest of the file continues with all other functions unchanged except the music parts already patched ...
}