(function () {
  "use strict";

  var CFG = window.CONFIG || {};
  var API = (CFG.API_URL || "").replace(/\/$/, "");
  var TOKEN = "carta-sesion";
  var USUARIO = "carta-usuario";
  var MIS_LLAVES = "carta-mis-llaves";
  var $app = document.getElementById("app");
  var $nav = document.getElementById("nav");
  var offset = 0;          // diferencia entre el reloj del servidor y el del teléfono
  var limpiar = null;      // para parar temporizadores al cambiar de pantalla

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function ahora() { return Date.now() + offset; }
  function sesion() { return localStorage.getItem(TOKEN); }

  function api(path, opts) {
    opts = opts || {};
    var headers = { "Content-Type": "application/json" };
    if (sesion()) headers.Authorization = "Bearer " + sesion();
    return fetch(API + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: "no-store"
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (data) {
        if (!r.ok) {
          if (r.status === 401) {
            localStorage.removeItem(TOKEN);
            localStorage.removeItem(USUARIO);
          }
          var e = new Error((data && data.error) || "red");
          e.status = r.status;
          throw e;
        }
        return data;
      });
    });
  }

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
    // Si ya pasó al pintar, no arranques un temporizador ni recargues.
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

  function renderNav() {
    var logueado = !!sesion();
    var items = logueado
      ? [["/", "Sobres"], ["/escribir", "Escribir"], ["/mis-cartas", "Mis cartas"], ["/ajustes", "Ajustes"]]
      : [["/", "Sobres"], ["/entrar", "Entrar"]];
    var actual = ruta();
    $nav.hidden = false;
    $nav.innerHTML = items.map(function (it) {
      return '<a href="#' + it[0] + '" class="' + ("/" + actual.split("/")[1] === it[0] || (actual === "/" && it[0] === "/") ? "on" : "") + '">' + it[1] + "</a>";
    }).join("");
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

  // ---------- Pantallas ----------

  function vistaInicio() {
    if (!sesion()) {
      location.hash = "#/entrar";
      return Promise.resolve();
    }
    return sincronizarReloj().then(function (h) {
      return api("/api/sobres").then(function (sobres) {
        var ya = new Date(h.abre_en).getTime() <= ahora();
        var orden = sobres.slice().sort(function () { return Math.random() - 0.5; });
        $app.innerHTML =
          '<section class="pantalla">' +
          '<p class="kicker">con amor</p><h1>Para ti</h1>' +
          '<p class="sub">Estos sobres se abren a medianoche del 31 de diciembre de 2026, hora de Cuba.</p>' +
          '<div class="cuenta" id="cuenta"></div>' +
          '<div class="sobres">' +
          orden.map(function (s) {
            var abierta = ya || s.abierta;
            return '<a class="sobre ' + (abierta ? "abierto" : "") + '" href="#/carta/' + esc(s.id) + '"><span>' +
              esc(s.destinatario) + '</span><small>' + (abierta ? "Ábrela" : "Cerrada") + "</small></a>";
          }).join("") +
          '</div><p class="ayuda-enlace"><a href="#/ayuda">¿Cómo funciona?</a></p></section>';
        var el = document.getElementById("cuenta");
        if (ya) {
          el.innerHTML = '<p class="sub">Ya se pueden abrir</p>';
          return;
        }
        limpiar = cuenta(el, h.abre_en, function () {
          var nodos = $app.querySelectorAll(".sobre");
          for (var i = 0; i < nodos.length; i++) {
            nodos[i].classList.add("abierto");
            var small = nodos[i].querySelector("small");
            if (small) small.textContent = "Ábrela";
          }
        });
      }).catch(function (e) {
        if (e.status === 401) {
          location.hash = "#/entrar";
          return;
        }
        throw e;
      });
    });
  }

  function vistaEntrar() {
    $app.innerHTML =
      '<section class="pantalla"><p class="kicker">cuenta</p><h1>Entrar</h1>' +
      '<form id="f" class="form"><label>Usuario<input name="usuario" autocomplete="username" required maxlength="60"></label>' +
      '<label>Contraseña<input name="clave" type="password" autocomplete="current-password" required maxlength="200"></label>' +
      '<p class="fallo" id="err" hidden></p><button type="submit">Entrar</button></form></section>';
    document.getElementById("f").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, err = document.getElementById("err");
      err.hidden = true;
      api("/api/login", { method: "POST", body: { usuario: f.usuario.value, clave: f.clave.value } })
        .then(function (r) {
          localStorage.setItem(TOKEN, r.token);
          localStorage.setItem(USUARIO, r.usuario);
          location.hash = "#/escribir";
        })
        .catch(function (x) {
          err.textContent = x.status === 429 ? "Demasiados intentos. Espera unos minutos." : "Usuario o contraseña incorrectos.";
          err.hidden = false;
        });
    });
  }
