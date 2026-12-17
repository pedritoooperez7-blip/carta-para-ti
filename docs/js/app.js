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

  function vistaCarta(id) {
    return api("/api/cartas/" + encodeURIComponent(id)).then(function (m) {
      if (!m.abierta) return pantallaEspera(m, id);
      var llave = sessionStorage.getItem("llave-" + id);
      if (llave) {
        return mostrarCarta(id, m, llave).catch(function () {
          sessionStorage.removeItem("llave-" + id);
          return pedirLlave(id, m);
        });
      }
      return pedirLlave(id, m);
    }, function (e) {
      if (e.status === 404) throw new Error("Esta carta no existe o el enlace está mal.");
      throw e;
    });
  }

  function pantallaEspera(m, id) {
    $app.innerHTML =
      '<section class="pantalla"><p class="kicker">con amor</p><h2>Esta carta es para ti</h2>' +
      '<p class="sub">La puedes abrir en</p><div class="cuenta" id="cuenta"></div>' +
      '<p class="sub">31 de diciembre de 2026, a las 12 de la noche, hora de Cuba.</p></section>';
    limpiar = cuenta(document.getElementById("cuenta"), m.abre_en, function () { route(); });
  }

  var fallidos = 0;
  function pedirLlave(id, m) {
    $app.innerHTML =
      '<section class="pantalla"><div class="puerta"><form id="f" autocomplete="off">' +
      '<p class="kicker">la llave</p><h2>Escribe la llave</h2>' +
      '<p class="pista">Para ' + esc(m.destinatario) + '. Solo se abre con la llave que te dieron.</p>' +
      '<label>Llave<input name="llave" required maxlength="80" autocapitalize="none" autocorrect="off" spellcheck="false"></label>' +
      '<p class="fallo" id="err" hidden>Esa llave no abre esta carta.</p>' +
      '<button type="submit" id="abrir">Abrir</button></form></div></section>';
    var f = document.getElementById("f");
    var err = document.getElementById("err");
    var boton = document.getElementById("abrir");
    f.llave.focus();
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var llave = Caja.normalizarLlave(f.llave.value);
      err.hidden = true;
      if (llave.length < 8) { err.hidden = false; return; }
      boton.disabled = true;
      boton.textContent = "Abriendo…";
      var pausa = Math.min(fallidos, 6) * 500;
      setTimeout(function () {
        mostrarCarta(id, m, llave).then(function () {
          fallidos = 0;
        }).catch(function () {
          fallidos++;
          boton.disabled = false;
          boton.textContent = "Abrir";
          err.hidden = false;
          f.llave.select();
        });
      }, pausa);
    });
  }

  function mostrarCarta(id, m, llave) {
    return Caja.descifrarTexto(llave, m.sobre).then(function (texto) {
      var datos = JSON.parse(texto);
      if (!datos || typeof datos.titulo !== "string" || !Array.isArray(datos.parrafos)) throw new Error("carta");
      var fotosPromesas = [];
      for (var n = 0; n < (m.fotos || 0); n++) {
        fotosPromesas.push(api("/api/cartas/" + encodeURIComponent(id) + "/fotos/" + n)
          .then(function (p) { return Caja.descifrarTexto(llave, p); }));
      }
      return Promise.all(fotosPromesas).then(function (fotos) {
        sessionStorage.setItem("llave-" + id, llave);
        $app.innerHTML =
          '<article class="carta carta-ref pantalla"><p class="kicker">una carta</p><h1>' + esc(datos.titulo) + "</h1>" +
          '<p class="para">' + datos.parrafos.map(function (p) { return "<span>" + esc(p) + "</span>"; }).join("") + "</p>" +
          (fotos.length ? '<div class="fotos">' + fotos.map(function (src) { return '<img alt="Foto de la carta" src="' + esc(src) + '">'; }).join("") + "</div>" : "") +
          '<div class="acciones"><button class="sec" id="brindis" type="button">Brindar · Feliz 2027</button>' +
          (m.whatsapp ? '<a class="btn" target="_blank" rel="noopener" href="https://wa.me/' + esc(m.whatsapp) + '?text=' +
            encodeURIComponent("Leí tu carta") + '">Responder por WhatsApp</a>' : "") +
          '<a class="btn sec" href="#/">Volver</a></div></article>';
        document.getElementById("brindis").addEventListener("click", function () {
          var v = document.createElement("div");
          v.className = "brindis";
          v.textContent = "Feliz 2027 🥂";
          v.addEventListener("click", function () { v.remove(); });
          document.body.appendChild(v);
        });
      });
    });
  }
