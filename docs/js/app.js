(function () {
  "use strict";

  var CFG = window.CONFIG || {};
  var API = (CFG.API_URL || "").replace(/\/$/, "");
  var TOKEN = "carta-sesion";
  var USUARIO = "carta-usuario";
  var MIS_LLAVES = "carta-mis-llaves";
  var SOBRES_CACHE = "carta-sobres";
  var AHORRO_PREFERENCIA = "carta-ahorro-manual";
  var MUSICA_PREFERENCIA = "carta-musica-desactivada";
  var MUSICA_SRC = "assets/musica.mp3?v=8";
  var $app = document.getElementById("app");
  var $nav = document.getElementById("nav");
  var offset = 0;
  var limpiar = null;
  var soyAdmin = null;
  var rutaGen = 0;
  var musicaPendiente = false;
  var modoAhorro = false;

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
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return Promise.reject(new Error("Failed to fetch"));
      }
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
              try { localStorage.removeItem(SOBRES_CACHE); } catch (e) {}
              limpiarCachePrivadaSW();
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

  function limpiarCachePrivadaSW() {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: "CLEAR_PRIVATE_CACHES" });
    }
  }

  function preferenciaMusicaDesactivada() {
    try { return localStorage.getItem(MUSICA_PREFERENCIA) === "1"; }
    catch (e) { return false; }
  }

  function guardarPreferenciaMusica(desactivada) {
    try { localStorage.setItem(MUSICA_PREFERENCIA, desactivada ? "1" : "0"); }
    catch (e) {}
  }

  function limitarSobres(sobres) {
    var copia = Array.isArray(sobres) ? sobres.slice(0, 400) : [];
    var serializado = JSON.stringify(copia);
    while (copia.length && serializado.length > 400000) {
      copia.pop();
      serializado = JSON.stringify(copia);
    }
    return copia;
  }
  function guardarSobres(sobres) {
    var copia = limitarSobres(sobres);
    var serializado = JSON.stringify(copia);
    try { localStorage.setItem(SOBRES_CACHE, serializado); } catch (e) {}
  }
  function leerSobres() {
    try {
      var serializado = localStorage.getItem(SOBRES_CACHE);
      if (!serializado) return null;
      var guardados = JSON.parse(serializado);
      if (Array.isArray(guardados)) {
        var limitados = limitarSobres(guardados);
        if (limitados.length !== guardados.length || JSON.stringify(limitados).length !== serializado.length) {
          guardarSobres(limitados);
        }
        return limitados;
      }
      localStorage.removeItem(SOBRES_CACHE);
    } catch (e) {
      try { localStorage.removeItem(SOBRES_CACHE); } catch (x) {}
    }
    return null;
  }

  function calidadConexion() {
    var conexion = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    var efectiva = conexion && String(conexion.effectiveType || "").toLowerCase();
    var lenta = efectiva === "slow-2g" || efectiva === "2g" || efectiva === "3g";
    if (conexion && typeof conexion.downlink === "number" && conexion.downlink < 1) lenta = true;
    return {
      offline: navigator.onLine === false,
      lenta: !!lenta,
      saveData: !!(conexion && conexion.saveData)
    };
  }

  function guardarPreferenciaAhorro(valor) {
    try { localStorage.setItem(AHORRO_PREFERENCIA, valor); }
    catch (e) {}
  }

  function actualizarEstadoRed() {
    var anterior = modoAhorro;
    var calidad = calidadConexion();
    var preferencia = null;
    try { preferencia = localStorage.getItem(AHORRO_PREFERENCIA); }
    catch (e) {}
    var automatico = calidad.offline || calidad.lenta || calidad.saveData;
    modoAhorro = preferencia === "on" || (preferencia !== "off" && automatico);
    document.body.classList.toggle("modo-ahorro", modoAhorro);

    var estado = document.getElementById("network-status");
    var boton = document.getElementById("btn-ahorro");
    if (estado) {
      estado.textContent = calidad.offline
        ? "Sin conexión"
        : (calidad.lenta
          ? "Conexión inestable / lenta"
          : (calidad.saveData ? "Ahorro de datos detectado" : (modoAhorro ? "Modo ahorro activado" : "")));
      estado.hidden = !estado.textContent;
    }
    if (boton) {
      boton.textContent = modoAhorro ? "Desactivar ahorro" : "Activar ahorro";
      boton.setAttribute("aria-pressed", modoAhorro ? "true" : "false");
      boton.setAttribute("aria-label", modoAhorro ? "Desactivar modo ahorro" : "Activar modo ahorro");
    }

    if (!anterior && modoAhorro) {
      var audioActivo = document.getElementById("musica");
      if (audioActivo && !audioActivo.paused) {
        audioActivo.pause();
      }
      musicaPendiente = false;
      actualizarBotonesMusica();
    }
    if (musicaPendiente && navigator.onLine !== false && !preferenciaMusicaDesactivada()) {
      intentarMusica(false);
    }
  }

  function alternarModoAhorro() {
    guardarPreferenciaAhorro(modoAhorro ? "off" : "on");
    actualizarEstadoRed();
  }

  function actualizarBotonesMusica() {
    var audio = document.getElementById("musica");
    var activa = !!(audio && !audio.paused);
    var fijo = document.getElementById("btn-musica");
    if (fijo) {
      fijo.textContent = activa ? "❚❚" : "♪";
      fijo.setAttribute("aria-label", activa ? "Pausar música" : "Activar música");
    }
    var carta = document.getElementById("musica-carta");
    if (carta) {
      carta.classList.toggle("on", activa);
      carta.setAttribute("aria-label", activa ? "Pausar música" : "Activar música");
      var etiqueta = carta.querySelector("span:last-child");
      if (etiqueta) etiqueta.textContent = activa ? "Pausa" : "Música";
    }
  }

  function asegurarMusica() {
    var audio = document.getElementById("musica");
    if (!audio) return null;
    if (!audio.getAttribute("src")) {
      audio.src = MUSICA_SRC;
      audio.load();
    }
    return audio;
  }
  function intentarMusica(activacionUsuario) {
    if (activacionUsuario) guardarPreferenciaMusica(false);
    else if (preferenciaMusicaDesactivada()) return Promise.resolve(false);
    var audio = asegurarMusica();
    if (!audio) return Promise.resolve(false);
    musicaPendiente = true;
    return Promise.resolve().then(function () { return audio.play(); }).then(function () {
      musicaPendiente = false;
      actualizarBotonesMusica();
      return true;
    }).catch(function () {
      musicaPendiente = true;
      return false;
    });
  }

  function detenerMusica(audio) {
    if (audio) audio.pause();
    musicaPendiente = false;
    guardarPreferenciaMusica(true);
    actualizarBotonesMusica();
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
    if (f <= ahora()) {
      el.innerHTML = '<p class="sub">Ya se pueden abrir</p>';
      return function () {};
    }
    h = setInterval(tick, 1000);
    tick();
    return function () { clearInterval(h); };
  }

  function errorHTML(e) {
    var msg = e && e.message === "Failed to fetch"
      ? (navigator.onLine === false
        ? "Estás sin conexión. Comprueba tu internet e inténtalo de nuevo."
        : "No se pudo conectar ahora. Revisa tu conexión e inténtalo de nuevo.")
      : (e && e.message) || "Algo salió mal.";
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
        if (document.body.classList.contains("modo-ahorro")) return;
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
      ? '<p class="pista aviso-sin-red">No se pudo actualizar por la conexión. Estos sobres se guardaron en este dispositivo y podrían no incluir cambios recientes.</p>'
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

  function vistaEntrar() {
    $app.innerHTML =
      '<section class="pantalla"><p class="kicker">cuenta</p><h1>Entrar</h1>' +
      '<form id="f" class="form"><label>Usuario<input name="usuario" autocomplete="username" required maxlength="60"></label>' +
      '<label>Contraseña<input name="clave" type="password" autocomplete="current-password" required maxlength="200"></label>' +
      '<p class="fallo" id="err" hidden></p><button type="submit">Entrar</button></form>' +
      '<p class="ayuda-enlace"><a href="#/registro">Crear una cuenta</a></p></section>';
    document.getElementById("f").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, err = document.getElementById("err");
      err.hidden = true;
      api("/api/login", { method: "POST", body: { usuario: f.usuario.value, clave: f.clave.value } })
        .then(function (r) {
          limpiarCachePrivadaSW();
          try { localStorage.removeItem(SOBRES_CACHE); } catch (e) {}
          localStorage.setItem(TOKEN, r.token);
          localStorage.setItem(USUARIO, r.usuario);
          soyAdmin = !!r.admin;
          location.hash = "#/escribir";
        })
        .catch(function (x) {
          err.textContent = x.status === 429 ? "Demasiados intentos. Espera unos minutos." : "Usuario o contraseña incorrectos.";
          err.hidden = false;
        });
    });
  }

  function vistaRegistro() {
    $app.innerHTML =
      '<section class="pantalla"><p class="kicker">cuenta</p><h1>Crear cuenta</h1>' +
      '<p class="aviso">Si pierdes el teléfono o borras los datos del navegador, tus cartas cifradas no se pueden recuperar.</p>' +
      '<form id="f" class="form"><label>Usuario<input name="usuario" autocomplete="username" required maxlength="60"></label>' +
      '<label>Contraseña (mínimo 8)<input name="clave" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></label>' +
      '<p class="fallo" id="err" hidden></p><button type="submit">Crear cuenta</button></form>' +
      '<p class="ayuda-enlace"><a href="#/entrar">Ya tengo cuenta</a></p></section>';
    document.getElementById("f").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, err = document.getElementById("err");
      err.hidden = true;
      api("/api/registro", { method: "POST", body: { usuario: f.usuario.value, clave: f.clave.value } })
        .then(function (r) {
          limpiarCachePrivadaSW();
          try { localStorage.removeItem(SOBRES_CACHE); } catch (e) {}
          localStorage.setItem(TOKEN, r.token);
          localStorage.setItem(USUARIO, r.usuario);
          soyAdmin = !!r.admin;
          location.hash = "#/";
        })
        .catch(function (x) {
          if (x.status === 429) err.textContent = "Demasiados intentos. Espera unos minutos.";
          else if (x.message === "corta") err.textContent = "La contraseña debe tener al menos 8 caracteres.";
          else if (x.message === "usuario") err.textContent = "Elige un usuario de hasta 60 caracteres.";
          else err.textContent = "No se pudo crear la cuenta.";
          err.hidden = false;
        });
    });
  }

  function vistaCarta(id) {
    $nav.hidden = true;
    return api("/api/cartas/" + encodeURIComponent(id)).then(function (m) {
      var llave = sessionStorage.getItem("llave-" + id);
      if (!m.abierta) {
        // El autor ve su carta completa (fotos y texto) con la llave guardada en este dispositivo.
        var llavePropia = "";
        try { llavePropia = (JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}"))[id] || ""; } catch (x) {}
        if (m.propia && m.sobre && llavePropia) {
          return mostrarCarta(id, m, llavePropia, true).catch(function () { return pantallaEspera(m, id); });
        }
        return pantallaEspera(m, id);
      }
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
    $nav.hidden = true;
    var autor = String((m && m.autor) || "").trim();
    $app.innerHTML =
      '<section class="pantalla pantalla-espera">' +
      '<p class="kicker">con amor</p>' +
      '<h2 class="titulo-espera">Esta carta es para ti</h2>' +
      '<p class="de-amor">' + (autor ? 'con amor de ' + esc(autor) : "con amor") + "</p>" +
      '<p class="para-quien">Para ' + esc(m.destinatario || "ti") + "</p>" +
      '<p class="cuando">La puedes abrir en</p>' +
      '<div class="cuenta" id="cuenta"></div>' +
      '<p class="abre">' + esc(textoCuba(m.abre_en)) + "</p>" +
      '<p class="pista espera-ayuda">Hasta esa fecha solo verás esta pantalla. Cuando llegue el momento, introduce la llave que te enviaron para leer la carta.</p>' +
      '</section>';
    limpiar = cuenta(document.getElementById("cuenta"), m.abre_en, function () { route(); });
  }

  var fallidos = 0;
  function pedirLlave(id, m) {
    $nav.hidden = true;
    $app.innerHTML =
      '<section class="pantalla escena-llave">' +
      '<p class="kicker">con amor</p><h1>Para ti</h1>' +
      '<div class="sobres sobres-fondo-vivo" id="fondo-sobres">' +
      htmlSobre({ destinatario: m.destinatario, id: id, inicial: m.inicial }, true, false) +
      "</div></section>" +
      '<div class="puerta"><div class="tarjeta-palabra"><form id="f" autocomplete="off">' +
      '<p class="kicker-crema">la clave</p>' +
      '<h2 class="titulo-crema">Escribe la clave</h2>' +
      '<p class="pista-crema">La fecha de apertura ya llegó. Introduce la llave que te enviaron para leer la carta.</p>' +
      '<div class="linea-crema"></div>' +
      '<input name="llave" class="input-palabra" required maxlength="80" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="" aria-label="Clave">' +
      '<p class="fallo" id="err" hidden>Esa clave no abre esta carta.</p>' +
      '<button type="submit" class="btn-abrir-crema" id="abrir">Abrir</button>' +
      "</form></div></div>";
    if (sesion()) {
      api("/api/sobres").then(function (sobres) {
        var fondo = document.getElementById("fondo-sobres");
        if (!fondo || !sobres || !sobres.length) return;
        var orden = sobres.slice().sort(function () { return Math.random() - 0.5; });
        fondo.innerHTML = orden.map(function (s) { return htmlSobre(s, !!s.abierta, false); }).join("");
      }).catch(function () {});
    }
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
        mostrarCarta(id, m, llave).then(function () { fallidos = 0; }).catch(function () {
          fallidos++;
          boton.disabled = false;
          boton.textContent = "Abrir";
          err.hidden = false;
          f.llave.select();
        });
      }, pausa);
    });
  }

  function mostrarCarta(id, m, llave, vistaPrevia) {
    return Caja.descifrarTexto(llave, m.sobre).then(function (texto) {
      var datos = JSON.parse(texto);
      if (!datos || typeof datos.titulo !== "string" || !Array.isArray(datos.parrafos)) throw new Error("carta");
      var fotosPromesas = [];
      for (var n = 0; n < (m.fotos || 0); n++) {
        fotosPromesas.push(api("/api/cartas/" + encodeURIComponent(id) + "/fotos/" + n)
          .then(function (p) { return Caja.descifrarTexto(llave, p); })
          .catch(function () { return ""; }));
      }
      return Promise.all(fotosPromesas).then(function (fotos) {
        fotos = fotos.filter(Boolean);
        if (!vistaPrevia) sessionStorage.setItem("llave-" + id, llave);
        $nav.hidden = true;
        document.body.classList.add("leyendo");
        var fechaTxt = "";
        try { fechaTxt = new Date(m.abre_en || Date.now()).toLocaleDateString("es", { day: "numeric", month: "long" }); } catch (x) {}
        var autor = String((m && m.autor) || datos.autor || "").trim();
        $app.innerHTML =
          '<article class="carta-abierta pantalla">' +
          (vistaPrevia ? '<p class="pista">Vista previa: así la verá ' + esc(m.destinatario || "quien la reciba") + ' el ' + esc(textoCuba(m.abre_en)) + '. <a href="#/mis-cartas">Volver a Mis cartas</a></p>' : "") +
          '<p class="kicker-carta">una carta</p>' +
          '<h1 class="titulo-carta">' + esc(datos.titulo) + "</h1>" +
          (fechaTxt ? '<p class="fecha-carta">' + esc(fechaTxt) + "</p>" : "") +
          '<div class="regla-carta"></div>' +
          (fotos.length ? '<div class="fotos-carta">' + fotos.map(function (src) { return '<img alt="" src="' + esc(src) + '">'; }).join("") + "</div>" : "") +
          '<div class="cuerpo-carta">' + datos.parrafos.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") + "</div>" +
          '<div class="cierre-carta">' +
          '<p class="firma-carta">' + (autor ? 'Con amor de ' : "Con amor") + (autor ? '<span class="firma-nombre">' + esc(autor) + "</span>" : "") + "</p>" +
          '<button class="btn-musica-carta" id="musica-carta" type="button" aria-label="Música"><span class="play" aria-hidden="true"></span><span>Música</span></button>' +
          "</div></article>";
        var btnCarta = document.getElementById("musica-carta");
        var audioCarta = document.getElementById("musica");
        function pintarMusica() {
          if (!btnCarta) return;
          var on = audioCarta && !audioCarta.paused;
          btnCarta.classList.toggle("on", on);
          btnCarta.setAttribute("aria-label", on ? "Pausar música" : "Activar música");
          var etiq = btnCarta.querySelector("span:last-child");
          if (etiq) etiq.textContent = on ? "Pausa" : "Música";
        }
        if (btnCarta && audioCarta) {
          pintarMusica();
          btnCarta.addEventListener("click", function () {
            if (audioCarta.paused && musicaPendiente && !modoAhorro) detenerMusica(audioCarta);
            else if (audioCarta.paused) intentarMusica(true).then(function (ok) { if (ok) pintarMusica(); });
            else detenerMusica(audioCarta);
            pintarMusica();
            var fijo = document.getElementById("btn-musica");
            if (fijo) fijo.textContent = audioCarta.paused ? "♪" : "❚❚";
          });
        }
      });
    });
  }

  function comprimirImagen(fuente) {
    var w0 = fuente.naturalWidth || fuente.width;
    var h0 = fuente.naturalHeight || fuente.height;
    if (!w0 || !h0) throw new Error("foto_invalida");
    var escala = Math.min(1, 960 / Math.max(w0, h0));
    var tw = Math.max(1, Math.round(w0 * escala));
    var th = Math.max(1, Math.round(h0 * escala));
    var canvas = document.createElement("canvas");
    var ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("foto_invalida");
    var calidad = 0.68;
    var tipo = "image/webp";
    var data = "";
    for (var i = 0; i < 8; i++) {
      canvas.width = tw;
      canvas.height = th;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, tw, th);
      ctx.drawImage(fuente, 0, 0, tw, th);
      try { data = canvas.toDataURL(tipo, calidad); }
      catch (e) {
        if (tipo === "image/webp") {
          tipo = "image/jpeg";
          continue;
        }
        throw new Error("foto_invalida");
      }
      if (tipo === "image/webp" && data.indexOf("data:image/webp") !== 0) {
        tipo = "image/jpeg";
        continue;
      }
      if (data && data.indexOf("data:image/") === 0 && data.length <= 120000) return data;
      if (calidad > 0.52) calidad = Math.round((calidad - 0.08) * 100) / 100;
      else {
        tw = Math.max(480, Math.round(tw * 0.75));
        th = Math.max(480, Math.round(th * 0.75));
        calidad = 0.60;
      }
    }
    if (data && data.indexOf("data:image/") === 0 && data.length <= 180000) return data;
    throw new Error("foto_grande");
  }

  function resizeConImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      var listo = false;
      function terminar(fn, val) {
        if (listo) return;
        listo = true;
        clearTimeout(timer);
        URL.revokeObjectURL(url);
        img.onload = img.onerror = null;
        img.src = "";
        fn(val);
      }
      var timer = setTimeout(function () { terminar(reject, new Error("foto_invalida")); }, 25000);
      img.onload = function () {
        try { terminar(resolve, comprimirImagen(img)); }
        catch (e) { terminar(reject, e && e.message ? e : new Error("foto_invalida")); }
      };
      img.onerror = function () { terminar(reject, new Error("foto_invalida")); };
      img.src = url;
    });
  }

  function resizeImagen(file) {
    if (!file || !file.size) return Promise.reject(new Error("foto_invalida"));
    if (file.size > 30 * 1024 * 1024) return Promise.reject(new Error("foto_grande"));
    if (window.createImageBitmap) {
      return createImageBitmap(file).then(function (bmp) {
        try { return comprimirImagen(bmp); }
        finally { if (bmp.close) bmp.close(); }
      }, function () { return resizeConImage(file); });
    }
    return resizeConImage(file);
  }

  function cubaAISO(valor) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(valor || "");
    if (!m) return null;
    var objetivo = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    var fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Havana", hourCycle: "h23", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit"
    });
    var t = objetivo;
    for (var i = 0; i < 3; i++) {
      var map = {};
      fmt.formatToParts(new Date(t)).forEach(function (p) { map[p.type] = p.value; });
      var visto = Date.UTC(+map.year, +map.month - 1, +map.day, +map.hour, +map.minute);
      var delta = objetivo - visto;
      if (delta === 0) break;
      t += delta;
    }
    return new Date(t).toISOString();
  }

  function textoCuba(iso) {
    try {
      return new Date(iso).toLocaleString("es", { timeZone: "America/Havana", dateStyle: "full", timeStyle: "short" }) + " (hora de Cuba)";
    } catch (e) { return iso; }
  }

  function copiarTexto(texto, aviso, confirmado) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(texto).then(function () { aviso.textContent = confirmado || "Copiado"; })
        .catch(function () { aviso.textContent = "Cópialo a mano: " + texto; });
    }
    aviso.textContent = "Cópialo a mano: " + texto;
    return Promise.resolve();
  }

  function vistaEscribir() {
    $app.innerHTML =
      '<section class="pantalla"><p class="kicker">nueva</p><h1>Escribir una carta</h1>' +
      '<form id="f" class="form">' +
      '<label>Para<input name="destinatario" maxlength="60" required></label>' +
      '<label>Tu carta<textarea name="texto" maxlength="1500" rows="10" required></textarea></label>' +
      '<label>Fotos (hasta 4)<input name="fotos" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple></label>' +
      '<p class="pista" id="fotos-nota">En el iPhone se convierten a JPG. Se reducen aquí antes de subir.</p>' +
      '<label>Tu WhatsApp para las respuestas (opcional)<input name="whatsapp" inputmode="tel" maxlength="20" placeholder="53 + número"></label>' +
      '<label>Llave<div class="fila"><input name="llave" minlength="8" maxlength="80" required>' +
      '<button type="button" class="sec" id="gen">Generar</button></div></label>' +
      '<p class="pista">La llave no se guarda en el servidor. Mándasela tú a la persona por separado.</p>' +
      '<label>Abrir el (hora de Cuba)<input type="datetime-local" name="abrir" required></label>' +
      '<p class="pista">Debes elegir la fecha y hora en que se podrá abrir la carta.</p>' +
      '<button type="button" class="btn sec" id="ver-preview" aria-expanded="false">Ver vista previa</button>' +
      '<div id="editor-preview" class="editor-preview" hidden></div>' +
      '<p class="fallo" id="err" hidden></p><button type="submit">Crear carta</button></form>' +
      '<div id="listo"></div></section>';
    var form = document.getElementById("f");
    var preview = document.getElementById("editor-preview");
    var btnPreview = document.getElementById("ver-preview");
    var archivosPreview = [];
    var fotosPreview = [];
    var genPreview = 0;
    var cargandoPreview = false;
    function htmlPreview(cargando) {
      var nombre = form.destinatario.value.trim();
      var parrafos = form.texto.value.split(/\n+/).map(function (p) { return p.trim(); }).filter(Boolean);
      var autor = localStorage.getItem(USUARIO) || "";
      var fecha = form.abrir.value ? form.abrir.value.replace("T", " · ") + " (hora de Cuba)" : "";
      var fotosHtml = "";
      if (cargando) fotosHtml = '<p class="pista">Preparando las fotos…</p>';
      else if (fotosPreview.length) {
        fotosHtml = '<div class="fotos-carta">' + fotosPreview.map(function (url) {
          return '<img alt="" src="' + url + '">';
        }).join("") + "</div>";
      }
      preview.innerHTML =
        '<p class="pista preview-nota">Esta vista solo aparece aquí; la carta cifrada se enviará cuando pulses “Crear carta”.</p>' +
        '<article class="carta-abierta preview-carta">' +
        '<p class="kicker-carta">una carta</p>' +
        '<h2 class="titulo-carta">' + esc(nombre ? "Para " + nombre : "Tu carta") + "</h2>" +
        (fecha ? '<p class="fecha-carta">' + esc(fecha) + "</p>" : "") +
        '<div class="regla-carta"></div>' +
        fotosHtml +
        '<div class="cuerpo-carta">' + (parrafos.length ? parrafos.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") : '<p class="preview-vacio">Tu mensaje aparecerá aquí.</p>') + "</div>" +
        '<div class="cierre-carta"><p class="firma-carta">' + (autor ? 'Con amor de <span class="firma-nombre">' + esc(autor) + "</span>" : "Con amor") + "</p></div>" +
        "</article>" +
        (form.fotos.files && form.fotos.files.length > 4 ? '<p class="pista">Solo se mostrarán las primeras cuatro fotos.</p>' : "");
    }
    function pintarPreview() {
      if (preview.hidden) return;
      var archivos = Array.prototype.slice.call(form.fotos.files || []).slice(0, 4);
      var iguales = archivos.length === archivosPreview.length &&
        archivos.every(function (file, i) { return file === archivosPreview[i]; });
      if (iguales) { htmlPreview(cargandoPreview); return; }
      archivosPreview = archivos;
      fotosPreview = [];
      var ticket = ++genPreview;
      if (!archivos.length) { cargandoPreview = false; htmlPreview(false); return; }
      cargandoPreview = true;
      htmlPreview(true);
      var chain = Promise.resolve();
      var salidas = [];
      var fallos = 0;
      archivos.forEach(function (file) {
        chain = chain.then(function () {
          return resizeImagen(file).then(function (data) { salidas.push(data); }, function () { fallos++; });
        });
      });
      chain.then(function () {
        if (ticket !== genPreview) return;
        cargandoPreview = false;
        fotosPreview = salidas;
        if (preview.hidden) return;
        htmlPreview(false);
        if (!fallos) return;
        var aviso = document.createElement("p");
        aviso.className = "pista";
        aviso.textContent = fallos === 1
          ? "Una foto no se pudo previsualizar. Prueba con JPG o PNG."
          : fallos + " fotos no se pudieron previsualizar. Prueba con JPG o PNG.";
        preview.appendChild(aviso);
      });
    }
    btnPreview.addEventListener("click", function () {
      preview.hidden = !preview.hidden;
      btnPreview.setAttribute("aria-expanded", String(!preview.hidden));
      btnPreview.textContent = preview.hidden ? "Ver vista previa" : "Ocultar vista previa";
      if (!preview.hidden) pintarPreview();
      else {
        genPreview++;
        cargandoPreview = false;
        if (!fotosPreview.length) archivosPreview = [];
      }
    });
    form.addEventListener("input", pintarPreview);
    document.querySelector('[name=fotos]').addEventListener("change", pintarPreview);
    limpiar = function () { genPreview++; };
    document.getElementById("gen").addEventListener("click", function () {
      document.querySelector('[name=llave]').value = Caja.generarLlave();
    });
    document.querySelector('[name=fotos]').addEventListener("change", function (ev) {
      var nota = document.getElementById("fotos-nota");
      var n = ev.target.files ? ev.target.files.length : 0;
      if (!nota) return;
      if (!n) nota.textContent = "En el iPhone se convierten a JPG. Se reducen aquí antes de subir.";
      else if (n > 4) nota.textContent = "Elegiste " + n + ". Solo se suben las 4 primeras.";
      else nota.textContent = n + (n === 1 ? " foto lista para subir." : " fotos listas para subir.");
    });
    document.getElementById("f").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, err = document.getElementById("err");
      err.hidden = true;
      var llave = Caja.normalizarLlave(f.llave.value);
      if (llave.length < 8) { err.textContent = "La llave debe tener al menos 8 caracteres."; err.hidden = false; return; }
      var abrir = cubaAISO(f.abrir.value);
      if (!abrir) { err.textContent = "Debes elegir la fecha y hora de apertura."; err.hidden = false; return; }
      var archivos = Array.prototype.slice.call(f.fotos.files || []).slice(0, 4);
      var texto = f.texto.value.trim();
      if (!texto) { err.textContent = "Escribe algo."; err.hidden = false; return; }
      var parrafos = texto.split(/\n+/).map(function (p) { return p.trim(); }).filter(Boolean);
      var datos = { titulo: "Para " + f.destinatario.value.trim(), parrafos: parrafos, autor: localStorage.getItem(USUARIO) || "" };
      var boton = f.querySelector('[type=submit]');
      var progreso = document.getElementById("listo");
      boton.disabled = true; boton.textContent = "Creando…";
      progreso.hidden = false;
      function setProg(pct, txt) {
        progreso.innerHTML = "<p class=\"sub\">" + txt + "</p><progress max=\"100\" value=\"" + pct + "\"></progress>";
      }
      setProg(8, archivos.length ? "Procesando fotos…" : "Preparando…");
      var totalFotos = archivos.length;
      var prepProm = Caja.preparar(llave);
      var chain = prepProm.then(function (prep) {
        var fotosCifradas = [];
        var paso = Promise.resolve();
        archivos.forEach(function (file, idx) {
          paso = paso.then(function () {
            setProg(10 + Math.round((idx / Math.max(totalFotos, 1)) * 55), "Procesando foto " + (idx + 1) + " de " + totalFotos + "…");
            return resizeImagen(file).then(function (data) {
              setProg(10 + Math.round(((idx + 0.65) / Math.max(totalFotos, 1)) * 55), "Cifrando foto " + (idx + 1) + " de " + totalFotos + "…");
              return Caja.cifrarConPrep(prep, data).then(function (pack) { fotosCifradas.push(pack); });
            });
          });
        });
        return paso.then(function () {
          setProg(72, "Cifrando el texto…");
          return Caja.cifrarConPrep(prep, JSON.stringify(datos)).then(function (sobre) {
            return { sobre: sobre, fotos: fotosCifradas };
          });
        });
      });
      chain.then(function (armado) {
            setProg(85, "Subiendo al servidor…");
            return api("/api/cartas", {
              method: "POST",
              body: {
                destinatario: f.destinatario.value.trim(),
                sobre: armado.sobre,
                fotos: armado.fotos,
                whatsapp: (f.whatsapp.value || "").replace(/\D/g, "").slice(0, 20) || null,
                abre_en: abrir
              }
            }).then(function (res) {
              setProg(100, "¡Listo!");
              var llaveGuardada = false;
              try {
                var mis = JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}");
                mis[res.id] = llave;
                localStorage.setItem(MIS_LLAVES, JSON.stringify(mis));
                llaveGuardada = true;
              } catch (x) {}
              var enlace = enlaceCarta(res.id);
              var waEnlace = "https://wa.me/?text=" + encodeURIComponent("Te escribí una carta. Ábrela aquí: " + enlace);
              var waLlave = "https://wa.me/?text=" + encodeURIComponent("La llave para abrir tu carta es: " + llave);
              f.style.display = "none";
              document.getElementById("listo").innerHTML =
                '<div class="aviso aviso-compacto">' +
                '<h2>¡Carta creada!</h2>' +
                '<p class="sub">' + (llaveGuardada
                  ? "La llave está guardada en este navegador, no en el servidor. Comparte el enlace y la llave por separado."
                  : "No se pudo guardar la llave en este navegador. Cópiala ahora y guárdala en un lugar seguro; no se puede recuperar.") + "</p>" +
                '<p class="dato"><span class="etiqueta">Enlace</span><br><a href="' + esc(enlace) + '">' + esc(enlace) + "</a></p>" +
                '<p class="dato"><span class="etiqueta">Llave</span><br><code>' + esc(llave) + "</code></p>" +
                '<div class="acciones acciones-compactas">' +
                '<button type="button" class="btn btn-copiar-enlace">Copiar enlace</button>' +
                '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(waEnlace) + '">WhatsApp: enlace</a>' +
                '<button type="button" class="btn sec btn-copiar-llave">Copiar llave</button>' +
                '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(waLlave) + '">WhatsApp: llave</a>' +
                '<a class="btn sec" href="#/escribir">Otra carta</a>' +
                '</div>' +
                '<p class="pista" id="copiado" hidden></p></div>';
              var aviso = document.getElementById("copiado");
              document.querySelector(".btn-copiar-enlace").addEventListener("click", function () {
                aviso.hidden = false;
                copiarTexto(enlace, aviso, "Enlace copiado. Envíalo por separado de la llave.");
              });
              document.querySelector(".btn-copiar-llave").addEventListener("click", function () {
                aviso.hidden = false;
                copiarTexto(llave, aviso, "Llave copiada. Envíala por separado del enlace.");
              });
            });
      }).catch(function (x) {
        var detalle = "";
        if (x && x.status === 401) detalle = "Tu sesión caducó. Vuelve a entrar.";
        else if (x && x.message === "Failed to fetch") detalle = navigator.onLine === false
          ? "Estás sin conexión. La carta no se envió; vuelve a intentarlo cuando regrese internet."
          : "No se pudo conectar. Revisa tu conexión e inténtalo de nuevo; la carta no se envió.";
        else if (x && x.message === "foto_invalida") detalle = "No se pudo leer una de las fotos. Elige JPG o PNG desde la galería.";
        else if (x && x.message === "foto_grande") detalle = "Una foto es demasiado pesada. Prueba con otra o sube menos.";
        else if (x && (x.name === "RangeError" || /too many arguments|Maximum call stack/i.test(String(x.message || "")))) detalle = "El teléfono no pudo preparar las fotos. Prueba con una sola.";
        else if (x && x.message === "sobre") detalle = "Error al cifrar o enviar el texto (código: sobre).";
        else if (x && x.message === "fotos") detalle = "Error con las fotos (código: fotos). Prueba con menos o más pequeñas.";
        else if (x && x.message === "destinatario") detalle = "Revisa el nombre del destinatario.";
        else if (x && x.message === "fecha") detalle = "La fecha de apertura no es válida.";
        else if (x && x.message === "whatsapp") detalle = "El número de WhatsApp no es válido (8 a 15 dígitos).";
        else if (x && x.message === "grande") detalle = "La carta es demasiado grande. Quita fotos o usa otras más ligeras.";
        else if (x && x.status) detalle = "Error del servidor (" + x.status + ")" + (x.message && x.message !== "red" ? ": " + x.message : "");
        else if (x && x.message) detalle = "Error: " + x.message;
        else detalle = "No se pudo guardar la carta. Revisa tu conexión.";
        err.textContent = detalle;
        err.hidden = false;
        boton.disabled = false; boton.textContent = "Crear carta";
        progreso.hidden = true;
      });
    });
  }

  function borrarCarta(id, destinatario) {
    var quien = String(destinatario || "").trim() || "esta persona";
    if (!confirm(
      "¿Borrar la carta para " + quien + "?\n\n" +
      "Solo tú, el autor, puedes hacerlo. El enlace dejará de funcionar y esta acción no se puede deshacer."
    )) return Promise.resolve(false);
    return api("/api/cartas/" + encodeURIComponent(id), { method: "DELETE" }).then(function () {
      try {
        var mis = JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}");
        if (mis && typeof mis === "object") {
          delete mis[id];
          localStorage.setItem(MIS_LLAVES, JSON.stringify(mis));
        }
      } catch (x) {
        try { localStorage.removeItem(MIS_LLAVES); } catch (e) {}
      }
      try {
        var sobres = leerSobres();
        if (Array.isArray(sobres)) {
          guardarSobres(sobres.filter(function (s) { return !s || s.id !== id; }));
        } else {
          localStorage.removeItem(SOBRES_CACHE);
        }
      } catch (x) {
        try { localStorage.removeItem(SOBRES_CACHE); } catch (e) {}
      }
      if (ruta() !== "/mis-cartas") return true;
      return vistaMisCartas().then(function () { return true; });
    });
  }

  function vistaMisCartas() {
    return api("/api/mis-cartas").then(function (lista) {
      if (!lista.length) {
        $app.innerHTML =
          '<section class="pantalla"><p class="kicker">tuyas</p><h1>Mis cartas</h1>' +
          '<p class="sub">Todavía no has escrito ninguna.</p>' +
          '<div class="acciones"><a class="btn" href="#/escribir">Escribir una</a></div></section>';
        return;
      }
      var mis = {};
      try { mis = JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}"); } catch (x) {}
      $app.innerHTML =
        '<section class="pantalla"><p class="kicker">tuyas</p><h1>Mis cartas</h1>' +
        '<p class="aviso aviso-llaves">Las llaves solo se guardan en este navegador, no en el servidor. Guarda una copia segura fuera de este dispositivo antes de cambiar de teléfono o borrar sus datos.</p>' +
        '<div class="lista">' +
        lista.map(function (c) {
          var enlace = enlaceCarta(c.id);
          var llave = mis[c.id] || "";
          var waEnlace = "https://wa.me/?text=" + encodeURIComponent("Te escribí una carta. Ábrela aquí: " + enlace);
          var waLlave = "https://wa.me/?text=" + encodeURIComponent("La llave para abrir tu carta es: " + llave);
          var html =
            '<div class="item item-propia">' +
            '<div class="item-cabecera">' +
            '<span class="item-nombre">' + esc(c.destinatario) + '</span>' +
            '<small>' + textoCuba(c.abre_en) + '</small></div>';
          if (llave) {
            html +=
              '<p class="dato dato-llave"><span class="etiqueta">Llave</span> <code>' + esc(llave) + '</code></p>' +
              '<div class="acciones acciones-compactas">' +
              '<button type="button" class="btn sec btn-copiar-enlace" data-enlace="' + esc(enlace) + '">Copiar enlace</button>' +
              '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(waEnlace) + '">WhatsApp: enlace</a>' +
              '<button type="button" class="btn sec btn-copiar-llave" data-llave="' + esc(llave) + '">Copiar llave</button>' +
              '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(waLlave) + '">WhatsApp: llave</a>' +
              '<a class="btn sec" href="#/carta/' + esc(c.id) + '">Abrir carta</a>' +
              '<button type="button" class="btn sec btn-borrar-carta" data-id="' + esc(c.id) + '" data-nombre="' + esc(c.destinatario || "") + '">Borrar</button>' +
              '</div>';
          } else {
            html +=
              '<p class="fallo aviso-sin-llave">No hay una llave guardada en este navegador. Sin ella no podrás abrir la vista previa; búscala donde la guardaste.</p>' +
              '<div class="acciones acciones-compactas">' +
              '<a class="btn sec" href="#/carta/' + esc(c.id) + '">Abrir carta</a>' +
              '<button type="button" class="btn sec btn-borrar-carta" data-id="' + esc(c.id) + '" data-nombre="' + esc(c.destinatario || "") + '">Borrar</button>' +
              '</div>';
          }
          html += '</div>';
          return html;
        }).join("") +
        '</div><p class="pista" id="copiado-mis" hidden></p></section>';
      var aviso = document.getElementById("copiado-mis");
      var botonesEnlace = $app.querySelectorAll(".btn-copiar-enlace");
      for (var k = 0; k < botonesEnlace.length; k++) {
        botonesEnlace[k].addEventListener("click", function (ev) {
          aviso.hidden = false;
          copiarTexto(ev.currentTarget.getAttribute("data-enlace"), aviso, "Enlace copiado. Envíalo por separado de la llave.");
        });
      }
      var botonesLlave = $app.querySelectorAll(".btn-copiar-llave");
      for (var i = 0; i < botonesLlave.length; i++) {
        botonesLlave[i].addEventListener("click", function (ev) {
          var k = ev.currentTarget.getAttribute("data-llave");
          aviso.hidden = false;
          copiarTexto(k, aviso, "Llave copiada. Envíala por separado del enlace.");
        });
      }
      var botonesBorrar = $app.querySelectorAll(".btn-borrar-carta");
      for (var b = 0; b < botonesBorrar.length; b++) {
        botonesBorrar[b].addEventListener("click", function (ev) {
          var btn = ev.currentTarget;
          var id = btn.getAttribute("data-id");
          var nombre = btn.getAttribute("data-nombre") || "";
          btn.disabled = true;
          borrarCarta(id, nombre).then(function (borrada) {
            if (!borrada && document.body.contains(btn)) btn.disabled = false;
          }).catch(function (err) {
            if (document.body.contains(btn)) btn.disabled = false;
            var nota = document.getElementById("copiado-mis");
            if (!nota) return;
            nota.hidden = false;
            nota.classList.add("fallo");
            if (err && err.status === 401) nota.textContent = "Tu sesión caducó. Vuelve a entrar para borrar la carta.";
            else if (err && err.status === 404) nota.textContent = "Esa carta ya no existe o no es tuya.";
            else if (err && err.message === "Failed to fetch") nota.textContent = navigator.onLine === false
              ? "Estás sin conexión. La carta no se borró."
              : "No se pudo conectar. La carta no se borró.";
            else nota.textContent = "No se pudo borrar la carta. Inténtalo de nuevo.";
          });
        });
      }
    });
  }

  function vistaAjustes() {
    var u = localStorage.getItem(USUARIO) || "";
    $app.innerHTML =
      '<section class="pantalla"><p class="kicker">cuenta</p><h1>Ajustes</h1>' +
      '<p class="sub">Sesión de ' + esc(u) + '</p>' +
      '<p class="pista">El modo ahorro reduce animaciones y limita la carga de datos. Puedes activarlo o desactivarlo con el botón de la esquina superior izquierda.</p>' +
      '<h2 class="titulo-reporte">Ayuda y sugerencias</h2>' +
      '<p class="sub">Cuéntanos si algo no funciona o comparte una idea para mejorar la web.</p>' +
      '<div class="acciones acciones-ajustes">' +
      '<a class="btn" href="#/panel">Panel</a>' +
      '<button class="btn sec btn-ajustes-contacto" id="ajustes-reporte" type="button"><span class="icono-ajustes" aria-hidden="true">!</span><span>Reportar un problema</span></button>' +
      '<button class="btn sec btn-ajustes-contacto" id="ajustes-idea" type="button"><span class="icono-ajustes" aria-hidden="true">✦</span><span>Enviar una idea</span></button>' +
      '</div>' +
      '<div class="acciones">' +
      '<button class="sec" id="salir" type="button">Cerrar sesión</button>' +
      '</div></section>';
    document.getElementById("ajustes-reporte").addEventListener("click", abrirReporte);
    document.getElementById("ajustes-idea").addEventListener("click", abrirIdea);
    document.getElementById("salir").addEventListener("click", function () {
      limpiarCachePrivadaSW();
      localStorage.removeItem(TOKEN);
      localStorage.removeItem(USUARIO);
      try { localStorage.removeItem(SOBRES_CACHE); } catch (e) {}
      soyAdmin = false;
      location.hash = "#/";
    });
  }

  function celda(num, etiqueta) {
    return "<div><b>" + esc(num == null ? 0 : num) + "</b><span>" + esc(etiqueta) + "</span></div>";
  }

  function vistaPanel() {
    return Promise.all([api("/api/panel"), api("/api/panel/usuarios")]).then(function (resultados) {
      var d = resultados[0];
      var usuarios = resultados[1];
      var mb = (Number(d.espacio && d.espacio.bytesBase) / (1024 * 1024));
      var mbTxt = isFinite(mb) ? mb.toFixed(1) : "0";
      var cartas = d.cartas || {};
      var aperturas = d.aperturas || {};
      var seguridad = d.seguridad || {};
      var espacio = d.espacio || {};
      var usuariosActivos = usuarios.filter(function (u) { return u.activo; }).length;
      $app.innerHTML =
        '<section class="pantalla"><p class="kicker">admin</p><h1>Panel</h1>' +
        '<p class="sub">Números de la web. Desde aquí no se leen las cartas ni las fotos.</p>' +
        '<p class="cuando">Cartas</p>' +
        '<div class="cuenta">' +
        celda(cartas.total, "total") +
        celda(cartas.creadasHoy, "hoy") +
        celda(cartas.creadasSemana, "7 días") +
        celda(cartas.fotos, "fotos") +
        "</div>" +
        '<p class="cuando">Apertura</p>' +
        '<div class="cuenta">' +
        celda(aperturas.abiertas, "abiertas") +
        celda(aperturas.pendientes, "en espera") +
        celda(seguridad.sesionesActivas, "sesiones") +
        celda(seguridad.intentosFallidos24h, "fallos") +
        "</div>" +
        '<p class="sub">Espacio: ' + esc(mbTxt) + " MB de " + esc(espacio.limiteVolumenMB || 500) + " MB (" + esc(espacio.porcentajeVolumen) + "%).</p>" +
        '<p class="pista">Actualizado ahora. Los fallos son intentos de entrada incorrectos en 24 h.</p>' +
        '<p class="cuando">Usuarios</p>' +
        '<p class="sub">' + esc(usuarios.length) + ' registrados · ' + esc(usuariosActivos) + ' con sesión vigente</p>' +
        (usuarios.length
          ? '<ul class="lista">' + usuarios.map(function (u) {
            return '<li><strong>' + esc(u.usuario) + '</strong><small>Registro: ' + esc(textoCuba(u.creado)) + '</small><small>' +
              (u.activo ? "Sesión activa" : "Sin sesión activa") + "</small></li>";
          }).join("") + "</ul>"
          : '<p class="sub">Todavía no hay cuentas registradas.</p>') +
        "</section>";
    }, function (e) {
      if (e.status === 403) {
        var quien = localStorage.getItem(USUARIO) || "esta";
        $app.innerHTML =
          '<section class="pantalla"><p class="kicker">admin</p><h1>Panel</h1>' +
          '<p class="sub">La cuenta «' + esc(quien) + '» no es la de administrador. Tiene que coincidir, letra por letra, con el usuario admin del servicio.</p>' +
          '<div class="acciones"><a class="btn" href="#/ajustes">Volver</a></div></section>';
        return;
      }
      if (e.status === 401) { location.hash = "#/entrar"; return; }
      throw e;
    });
  }

  function vistaAyuda() {
    $app.innerHTML =
      '<section class="pantalla"><p class="kicker">ayuda</p><h1>Cómo funciona</h1>' +
      '<p class="sub">Escribe una carta personal, protégela con una llave secreta y compártela con quien quieras. La persona podrá leerla cuando llegue la fecha de apertura que elegiste.</p>' +
      '<h2>1. Crea tu cuenta y escribe</h2>' +
      '<p class="sub">Para crear una carta, inicia sesión o regístrate con un nombre de usuario y una contraseña. En “Escribir” indica para quién es, redacta el mensaje y, si quieres, añade hasta cuatro fotos. Puedes usar “Ver vista previa” para comprobar cómo quedará; solo se muestra en tu dispositivo. Las fotos se reducen y se cifran aquí antes de enviarse.</p>' +
      '<h2>2. Elige la llave y la fecha</h2>' +
      '<p class="sub">Escribe una llave secreta de al menos 8 caracteres o genera una automáticamente. Elige cuándo se podrá abrir: la fecha y hora se interpretan en la zona horaria de Cuba. Debes elegir obligatoriamente la fecha y hora de apertura (hora de Cuba).</p>' +
      '<p class="sub">La llave es imprescindible para leer la carta y no se envía al servidor. Guárdala y compártela con cuidado; si la pierdes, no hay una opción para recuperarla. En el dispositivo donde creaste la carta puede quedar guardada para permitirte verla antes de la fecha.</p>' +
      '<h2>3. Comparte el enlace</h2>' +
      '<p class="sub">Cuando termine de crearse, copia el enlace y envíaselo a la persona. Copia la llave y envíasela por separado, preferiblemente por otro medio. El enlace por sí solo no permite leer el contenido.</p>' +
      '<h2>4. Apertura y lectura</h2>' +
      '<p class="sub">Antes de la fecha, quien recibe el enlace verá para quién es la carta, quién la envió y una cuenta atrás; no podrá ver la vista previa del autor. Cuando llegue el momento, podrá abrir el enlace, escribir la llave y leer la carta y sus fotos. No necesita crear una cuenta. Si introduce una llave incorrecta, puede intentarlo de nuevo.</p>' +
      '<h2>Privacidad y conservación</h2>' +
      '<p class="sub">El texto y las fotos se cifran en el navegador antes de guardarse; el servidor no recibe la llave para descifrarlos. Para que la aplicación funcione, sí conserva algunos datos asociados, como el nombre de usuario del creador, el destinatario, la fecha de apertura y, si lo proporcionas, el WhatsApp. La llave no se guarda en el servidor.</p>' +
      '<p class="sub">Mantén la llave en un lugar seguro y no borres los datos del navegador del dispositivo donde creaste la carta hasta haberla compartido y comprobado. En “Mis cartas” puedes consultar tus cartas, volver a abrirlas y copiar el enlace y la llave si está guardada en ese dispositivo.</p>' +
      '<div class="acciones"><a class="btn" href="#/escribir">Escribir una carta</a><a class="btn sec" href="#/">Volver al inicio</a></div></section>';
  }

  function route() {
    rutaGen++;
    var gen = rutaGen;
    if (limpiar) { limpiar(); limpiar = null; }
    document.body.classList.remove("leyendo");
    var r = ruta();
    var partes = r.split("/");
    var yoP = asegurarAdmin();

    if ((r === "/" || r === "") && sesion()) {
      renderNav();
      sincronizarReloj().catch(function () {});
      yoP.then(function () { if (gen === rutaGen) renderNav(); });
      return cargarSobres(gen).catch(function (e) {
        if (gen !== rutaGen) return;
        $app.innerHTML = errorHTML(e);
      });
    }

    return yoP.then(function () {
      if (gen !== rutaGen) return;
      renderNav();
      var p = Promise.resolve();
      if (r === "/" || r === "") p = vistaInicio();
      else if (r === "/entrar") p = vistaEntrar();
      else if (r === "/registro") p = vistaRegistro();
      else if (r === "/escribir") p = protegida(vistaEscribir)();
      else if (r === "/mis-cartas") p = protegida(vistaMisCartas)();
      else if (r === "/ajustes") p = protegida(vistaAjustes)();
      else if (r === "/panel") p = protegida(vistaPanel)();
      else if (r === "/ayuda") p = vistaAyuda();
      else if (partes[1] === "carta" && partes[2]) p = vistaCarta(partes[2]);
      else {
        $app.innerHTML = errorHTML(new Error("Esta página no existe."));
        return;
      }
      return Promise.resolve(p);
    }).catch(function (e) {
      if (gen !== rutaGen) return;
      $app.innerHTML = errorHTML(e);
    });
  }

  var audio = document.getElementById("musica");
  var btnMusica = document.getElementById("btn-musica");
  if (btnMusica) btnMusica.addEventListener("click", function () {
    if (!audio) return;
    if (audio.paused && musicaPendiente && !modoAhorro) detenerMusica(audio);
    else if (audio.paused) intentarMusica(true);
    else detenerMusica(audio);
  });
  var btnAhorro = document.getElementById("btn-ahorro");
  if (btnAhorro) btnAhorro.addEventListener("click", alternarModoAhorro);

  window.addEventListener("online", actualizarEstadoRed);
  window.addEventListener("offline", actualizarEstadoRed);
  var conexion = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (conexion && conexion.addEventListener) conexion.addEventListener("change", actualizarEstadoRed);

  var WA_REPORT = "5352677163";
  function abrirWhatsAppReporte(texto) {
    var url = "https://wa.me/" + WA_REPORT + "?text=" + encodeURIComponent(texto);
    window.open(url, "_blank", "noopener");
  }
  function cerrarReporte() {
    var p = document.getElementById("panel-reporte");
    if (p) p.remove();
  }
  function abrirReporte() {
    cerrarReporte();
    var panel = document.createElement("div");
    panel.id = "panel-reporte";
    panel.className = "panel-reporte";
    panel.innerHTML =
      '<div class="panel-reporte-caja">' +
      '<button type="button" class="panel-reporte-cerrar" id="rep-cerrar" aria-label="Cerrar">×</button>' +
      '<p class="kicker">ayuda</p>' +
      '<h2 class="titulo-reporte">Reportar un problema</h2>' +
      '<p class="sub">Elige un problema frecuente o escribe el tuyo. Se abre WhatsApp con el mensaje listo.</p>' +
      '<div class="rep-opciones">' +
      '<button type="button" class="btn sec rep-op" data-msg="Hola, no puedo abrir una carta: la llave no funciona.">La llave no abre la carta</button>' +
      '<button type="button" class="btn sec rep-op" data-msg="Hola, el enlace de la carta no carga o da error.">El enlace no carga</button>' +
      '<button type="button" class="btn sec rep-op" data-msg="Hola, no puedo crear una carta / me sale error al guardar.">No puedo crear una carta</button>' +
      '<button type="button" class="btn sec rep-op" data-msg="Hola, no puedo entrar a mi cuenta o registrarme.">Problema al entrar / registrarme</button>' +
      '<button type="button" class="btn sec rep-op" data-msg="Hola, la página se ve en blanco o rota.">Pantalla en blanco</button>' +
      '<button type="button" class="btn sec rep-op" data-msg="Hola, no se oye la música.">La música no suena</button>' +
      '</div>' +
      '<label class="rep-label">Otro problema<textarea id="rep-texto" rows="3" maxlength="500" placeholder="Describe qué pasó…"></textarea></label>' +
      '<button type="button" class="btn" id="rep-enviar">Enviar por WhatsApp</button>' +
      '</div>';
    document.body.appendChild(panel);
    document.getElementById("rep-cerrar").addEventListener("click", cerrarReporte);
    panel.addEventListener("click", function (e) { if (e.target === panel) cerrarReporte(); });
    var ops = panel.querySelectorAll(".rep-op");
    for (var i = 0; i < ops.length; i++) {
      ops[i].addEventListener("click", function (ev) {
        abrirWhatsAppReporte(ev.currentTarget.getAttribute("data-msg"));
        cerrarReporte();
      });
    }
    document.getElementById("rep-enviar").addEventListener("click", function () {
      var txt = (document.getElementById("rep-texto").value || "").trim();
      if (!txt) { document.getElementById("rep-texto").focus(); return; }
      abrirWhatsAppReporte("Hola, reporto un problema:\n\n" + txt);
      cerrarReporte();
    });
  }

  function abrirIdea() {
    cerrarReporte();
    var panel = document.createElement("div");
    panel.id = "panel-reporte";
    panel.className = "panel-reporte";
    panel.innerHTML =
      '<div class="panel-reporte-caja">' +
      '<button type="button" class="panel-reporte-cerrar" id="idea-cerrar" aria-label="Cerrar">×</button>' +
      '<p class="kicker">ideas</p>' +
      '<h2 class="titulo-reporte">Comparte tu idea</h2>' +
      '<p class="sub">¿Qué te gustaría que mejoráramos o agregáramos? Se abrirá WhatsApp con tu mensaje listo.</p>' +
      '<label class="rep-label" for="idea-texto">Tu idea<textarea id="idea-texto" rows="4" maxlength="1000" placeholder="Escribe tu sugerencia…"></textarea></label>' +
      '<button type="button" class="btn" id="idea-enviar">Enviar por WhatsApp</button>' +
      '</div>';
    document.body.appendChild(panel);
    document.getElementById("idea-cerrar").addEventListener("click", cerrarReporte);
    panel.addEventListener("click", function (e) { if (e.target === panel) cerrarReporte(); });
    document.getElementById("idea-enviar").addEventListener("click", function () {
      var txt = (document.getElementById("idea-texto").value || "").trim();
      if (!txt) { document.getElementById("idea-texto").focus(); return; }
      abrirWhatsAppReporte("Hola, quiero compartir una idea para mejorar la web:\n\n" + txt);
      cerrarReporte();
    });
  }

  var btnReporte = document.getElementById("btn-reporte");
  if (btnReporte) btnReporte.addEventListener("click", abrirReporte);

  window.addEventListener("hashchange", route);
  asegurarCielo();
  actualizarEstadoRed();
  route();
})();
