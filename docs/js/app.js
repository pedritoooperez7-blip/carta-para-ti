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
  var MUSICA_LIGERA_SRC = "assets/musica-ligera.mp3?v=1"; // ~0,6 MB (la normal pesa ~1,6 MB)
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

  function feedbackRed(texto) {
    var el = document.getElementById("network-status");
    if (!el) return;
    if (!texto) {
      actualizarEstadoRed();
      return;
    }
    el.hidden = false;
    el.textContent = texto;
  }

  /** Traduce códigos de API / red a frases en español para el usuario. */
  /** Error con texto ya pensado para el usuario: mensajeUsuario lo muestra tal cual. */
  function errorUsuario(texto) {
    var e = new Error(texto);
    e.usuario = true;
    return e;
  }

  function mensajeUsuario(e) {
    if (!e) return "Algo salió mal. Inténtalo de nuevo.";
    if (e.usuario) return e.message;
    var m = e.message || "";
    if (m === "Failed to fetch") {
      return navigator.onLine === false
        ? "Estás sin conexión. Comprueba tu internet e inténtalo de nuevo."
        : "No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.";
    }
    var mapa = {
      espera: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
      datos: "Usuario o contraseña incorrectos.",
      no_sesion: "Tu sesión caducó. Vuelve a entrar.",
      no_existe: "No se encontró lo que buscabas.",
      cerrada: "Esta carta aún no se puede abrir.",
      destinatario: "Revisa el nombre del destinatario.",
      fecha: "La fecha de apertura no es válida.",
      whatsapp: "El número de WhatsApp no es válido (8 a 15 dígitos).",
      grande: "La carta es demasiado grande. Quita fotos o usa otras más ligeras.",
      sobre: "No se pudo preparar el contenido cifrado. Inténtalo de nuevo.",
      fotos: "Hubo un problema con las fotos. Prueba con menos o más pequeñas.",
      usuario: "El nombre de usuario no es válido.",
      corta: "La contraseña es demasiado corta (mínimo 8 caracteres).",
      no_disponible: "Ese nombre de usuario ya está en uso.",
      prohibido: "No tienes permiso para esta acción.",
      interno: "Error interno del servidor. Inténtalo más tarde.",
      foto_invalida: "No se pudo leer una de las fotos. Elige JPG o PNG.",
      foto_grande: "Una foto es demasiado pesada. Prueba con otra."
    };
    if (mapa[m]) return mapa[m];
    if (e.status === 429) return mapa.espera;
    if (e.status === 401) return mapa.datos;
    if (e.status === 404) return mapa.no_existe;
    if (e.status === 413) return mapa.grande;
    if (e.status >= 500) return "El servidor no respondió bien. Inténtalo de nuevo en un momento.";
    // Cualquier otro texto técnico (códigos, mensajes en inglés) no se muestra tal cual.
    return "No se pudo completar la acción. Inténtalo de nuevo.";
  }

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
            if (r.status >= 500 && n + 1 < intentos) {
              feedbackRed("Reintentando… (" + (n + 2) + "/" + intentos + ")");
              return esperar(n).then(function () { return una(n + 1); });
            }
            feedbackRed(null);
            throw e;
          }
          feedbackRed(null);
          return data;
        });
      }, function (err) {
        if (timer) clearTimeout(timer);
        if (n + 1 < intentos) {
          feedbackRed(navigator.onLine === false
            ? "Sin conexión. Reintentando…"
            : "Reintentando… (" + (n + 2) + "/" + intentos + ")");
          return esperar(n).then(function () { return una(n + 1); });
        }
        feedbackRed(null);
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

  /** Versión ligera de la música si hay ahorro, saveData o conexión lenta; si no, la normal. */
  function srcMusica() {
    var cal = {};
    try { cal = calidadConexion(); } catch (e) {}
    return (modoAhorro || cal.saveData || cal.lenta) ? MUSICA_LIGERA_SRC : MUSICA_SRC;
  }

  function asegurarMusica() {
    var audio = document.getElementById("musica");
    if (!audio) return null;
    // No precargar el MP3 (~1,6 MB) en modo ahorro, saveData o conexión lenta.
    if (!audio.getAttribute("src")) {
      var cal = calidadConexion();
      if (!modoAhorro && !cal.saveData && !cal.lenta) {
        audio.src = srcMusica();
        audio.load();
      }
    }
    return audio;
  }
  function intentarMusica(activacionUsuario) {
    if (activacionUsuario) guardarPreferenciaMusica(false);
    else if (preferenciaMusicaDesactivada()) return Promise.resolve(false);
    // En ahorro solo si el usuario pulsó el botón explícitamente.
    if (!activacionUsuario && modoAhorro) return Promise.resolve(false);
    var audio = document.getElementById("musica");
    if (!audio) return Promise.resolve(false);
    // Carga bajo demanda solo cuando el usuario la pide (o no estamos en ahorro).
    if (!audio.getAttribute("src")) {
      audio.src = srcMusica();
      audio.load();
    }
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
    // En modo ahorro o conexión lenta/saveData no actualizamos cada segundo.
    var intervalo = 1000;
    try {
      var cal = calidadConexion();
      if (modoAhorro || cal.lenta || cal.saveData) intervalo = 30000;
    } catch (e) {}
    function pintar(ms) {
      var s = Math.floor(ms / 1000);
      var dias = Math.floor(s / 86400), hrs = Math.floor(s % 86400 / 3600),
          min = Math.floor(s % 3600 / 60), seg = s % 60;
      var partes = intervalo >= 10000
        ? [[dias, "días"], [hrs, "horas"], [min, "minutos"]]
        : [[dias, "días"], [hrs, "horas"], [min, "minutos"], [seg, "segundos"]];
      el.innerHTML = partes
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
    h = setInterval(tick, intervalo);
    tick();
    return function () { clearInterval(h); };
  }

  function errorHTML(e) {
    var msg = mensajeUsuario(e);
    return '<section class="pantalla"><h1>Vaya</h1><p class="sub" role="alert">' + esc(msg) + '</p><div class="acciones"><a class="btn" href="#/">Volver</a></div></section>';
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
      '<p class="fallo" id="err" role="alert" aria-live="assertive" hidden></p><button type="submit">Entrar</button></form>' +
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
      '<p class="fallo" id="err" role="alert" aria-live="assertive" hidden></p><button type="submit">Crear cuenta</button></form>' +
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
      if (e.status === 404) throw errorUsuario("Esta carta no existe o el enlace está mal.");
      throw e;
    });
  }

  function pantallaEspera(m, id) {
    $nav.hidden = true;
    var autor = String((m && m.autor) || "").trim();
    var enlace = enlaceCarta(id);
    $app.innerHTML =
      '<section class="pantalla pantalla-espera">' +
      '<p class="kicker">con amor</p>' +
      '<h2 class="titulo-espera">Esta carta es para ti</h2>' +
      '<p class="de-amor">' + (autor ? 'con amor de ' + esc(autor) : "con amor") + "</p>" +
      '<p class="para-quien">Para ' + esc(m.destinatario || "ti") + "</p>" +
      '<p class="cuando">La puedes abrir en</p>' +
      '<div class="cuenta" id="cuenta"></div>' +
      '<p class="abre">' + esc(textoCuba(m.abre_en)) + "</p>" +
      '<p class="pista espera-ayuda">Guarda este enlace (o anótalo). No necesitas crear una cuenta. Cuando llegue la fecha, vuelve a abrir el mismo enlace e introduce la llave que te enviaron por otro medio. Hasta entonces solo verás esta pantalla.</p>' +
      '<p class="pista"><button type="button" class="btn sec" id="copiar-enlace-espera">Copiar enlace</button></p>' +
      '<p class="pista" id="copiado-espera" hidden></p>' +
      '</section>';
    limpiar = cuenta(document.getElementById("cuenta"), m.abre_en, function () { route(); });
    var btn = document.getElementById("copiar-enlace-espera");
    var aviso = document.getElementById("copiado-espera");
    if (btn) {
      btn.addEventListener("click", function () {
        aviso.hidden = false;
        copiarTexto(enlace, aviso, "Enlace copiado. Guárdalo y vuelve cuando llegue la fecha.");
      });
    }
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
      '<p class="fallo" id="err" role="alert" aria-live="assertive" hidden>Esa clave no abre esta carta.</p>' +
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


  var BORRADOR_KEY = "carta-borrador";
  var borradorTimer = null;

  function leerBorrador() {
    try {
      var raw = sessionStorage.getItem(BORRADOR_KEY);
      if (!raw) return null;
      var b = JSON.parse(raw);
      if (!b || (Date.now() - (b.ts || 0)) > 7 * 24 * 60 * 60 * 1000) {
        sessionStorage.removeItem(BORRADOR_KEY);
        return null;
      }
      return b;
    } catch (e) { return null; }
  }

  function guardarBorradorCampos(f, extra) {
    try {
      if (!f) return;
      var data = {
        destinatario: f.destinatario ? f.destinatario.value : "",
        texto: f.texto ? f.texto.value : "",
        whatsapp: f.whatsapp ? f.whatsapp.value : "",
        llave: f.llave ? f.llave.value : "",
        abrir: f.abrir ? f.abrir.value : "",
        ts: Date.now(),
        pendienteEnvio: !!(extra && extra.pendienteEnvio)
      };
      // No guardar si todo vacío
      if (!data.destinatario && !data.texto && !data.llave) return;
      sessionStorage.setItem(BORRADOR_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  function programarGuardadoBorrador(f) {
    if (borradorTimer) clearTimeout(borradorTimer);
    borradorTimer = setTimeout(function () { guardarBorradorCampos(f, null); }, 600);
  }

  function limpiarBorrador() {
    try { sessionStorage.removeItem(BORRADOR_KEY); } catch (e) {}
  }


  // --- Carga diferida de módulos de ruta ---
  // Cada módulo (js/modulos/<nombre>.min.js) exporta CartaModulos[nombre].montar(core) → vistas.
  // Inicio y carta del destinatario siguen en este archivo: son el camino crítico y cargarlos aparte
  // añadiría un viaje extra en conexiones lentas.
  var MODULOS_V = "13";
  var modulosCargados = {};
  var modulosApi = {};
  function cargarModulo(nombre) {
    if (modulosCargados[nombre]) return modulosCargados[nombre];
    modulosCargados[nombre] = new Promise(function (resolve, reject) {
      function listo() {
        if (window.CartaModulos && window.CartaModulos[nombre]) {
          if (!modulosApi[nombre]) modulosApi[nombre] = window.CartaModulos[nombre].montar(window.CartaCore);
          resolve(modulosApi[nombre]);
        } else reject(new Error("modulo"));
      }
      if (window.CartaModulos && window.CartaModulos[nombre]) { listo(); return; }
      feedbackRed("Cargando…");
      var sc = document.createElement("script");
      sc.src = "js/modulos/" + nombre + ".min.js?v=" + MODULOS_V;
      sc.async = true;
      sc.onload = function () { feedbackRed(); try { listo(); } catch (e) { reject(e); } };
      sc.onerror = function () { feedbackRed(); reject(new Error("modulo")); };
      document.head.appendChild(sc);
    }).catch(function (e) {
      delete modulosCargados[nombre]; // permite reintentar al volver a entrar
      throw errorUsuario("No se pudo cargar esta sección. Revisa la conexión e inténtalo de nuevo.");
    });
    return modulosCargados[nombre];
  }

  function publicarCore() {
    window.CartaCore = {
      api: api,
      esc: esc,
      sesion: sesion,
      mensajeUsuario: mensajeUsuario,
      feedbackRed: feedbackRed,
      get app() { return $app; },
      get nav() { return $nav; },
      CFG: CFG,
      API: API,
      TOKEN: TOKEN,
      USUARIO: USUARIO,
      MIS_LLAVES: MIS_LLAVES,
      SOBRES_CACHE: SOBRES_CACHE,
      enlaceCarta: enlaceCarta,
      textoCuba: textoCuba,
      cubaAISO: cubaAISO,
      copiarTexto: copiarTexto,
      cuenta: cuenta,
      ahora: ahora,
      htmlSobre: htmlSobre,
      leerSobres: leerSobres,
      guardarSobres: guardarSobres,
      Caja: function () { return window.Caja; },
      leerBorrador: leerBorrador,
      guardarBorradorCampos: guardarBorradorCampos,
      programarGuardadoBorrador: programarGuardadoBorrador,
      limpiarBorrador: limpiarBorrador,
      limpiarCachePrivadaSW: limpiarCachePrivadaSW,
      setLimpiar: function (fn) { limpiar = fn; },
      getLimpiar: function () { return limpiar; },
      route: function () { return route(); },
      ruta: ruta,
      abrirReporte: function () { return abrirReporte(); },
      abrirIdea: function () { return abrirIdea(); },
      setSoyAdmin: function (v) { soyAdmin = v; },
      getModoAhorro: function () { return modoAhorro; },
      calidadConexion: calidadConexion
    };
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
      // Vistas de autor y cuenta: módulos con carga diferida (si falla la red se muestra un error claro, no una pantalla en blanco).
      if (r === "/" || r === "") p = vistaInicio();
      else if (r === "/entrar") p = vistaEntrar();
      else if (r === "/registro") p = vistaRegistro();
      else if (r === "/escribir") p = cargarModulo("escribir").then(function (m) { return protegida(m.vistaEscribir)(); });
      else if (r === "/mis-cartas") p = cargarModulo("miscartas").then(function (m) { return protegida(m.vistaMisCartas)(); });
      else if (r === "/ajustes") p = cargarModulo("ajustes").then(function (m) { return protegida(m.vistaAjustes)(); });
      else if (r === "/panel") p = cargarModulo("ajustes").then(function (m) { return protegida(m.vistaPanel)(); });
      else if (r === "/ayuda") p = cargarModulo("ajustes").then(function (m) { return m.vistaAyuda(); });
      else if (partes[1] === "carta" && partes[2]) p = vistaCarta(partes[2]);
      else {
        $app.innerHTML = errorHTML(errorUsuario("Esta página no existe."));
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

  window.addEventListener("online", function () {
    actualizarEstadoRed();
    var b = leerBorrador();
    if (b && b.pendienteEnvio) {
      feedbackRed("Conexión recuperada. Tienes un borrador pendiente en Escribir.");
    }
  });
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
      '<p class="sub">Elige un problema frecuente o escribe el tuyo. Se abre WhatsApp hacia el autor del proyecto (no se envía el contenido de ninguna carta al servidor).</p>' +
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
      '<p class="sub">¿Qué te gustaría que mejoráramos o agregáramos? Se abrirá WhatsApp hacia el autor del proyecto (no se envía el contenido de ninguna carta al servidor).</p>' +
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

  publicarCore(); // antes de la primera ruta: los módulos de ruta reciben window.CartaCore
  window.addEventListener("hashchange", route);
  asegurarCielo();
  actualizarEstadoRed();
  route();
})();
