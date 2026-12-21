(function () {
  "use strict";

  var CFG = window.CONFIG || {};
  var API = (CFG.API_URL || "").replace(/\/$/, "");
  var TOKEN = "carta-sesion";
  var USUARIO = "carta-usuario";
  var MIS_LLAVES = "carta-mis-llaves";
  var SOBRES_CACHE = "carta-sobres";
  var AHORRO_PREFERENCIA = "carta-ahorro-manual";
  var TEMA = "carta-tema"; // "oscuro" | "claro"; si no existe se sigue prefers-color-scheme
  var TEMA_COLOR = { oscuro: "#0f070c", claro: "#f7ece0" }; // <meta name="theme-color">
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
  var mensajeTransitorio = "";
  // Cola de acciones pendientes (cartas que no se pudieron enviar por la red). Solo metadatos en memoria;
  // el cuerpo cifrado vive en IndexedDB.
  var cola = { meta: [], listo: false, procesando: false, timer: null, espera: 20000, oyentes: [], ultimoMensaje: "" };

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

  /** Mensajes cortos y pasajeros ("Reintentando…", "Cargando…"). El estado persistente va en el banner. */
  function pintarTransitorio() {
    var el = document.getElementById("network-status");
    if (!el) return;
    el.textContent = mensajeTransitorio;
    el.hidden = !mensajeTransitorio;
  }
  function feedbackRed(texto) {
    mensajeTransitorio = texto || "";
    if (texto) pintarTransitorio();
    else actualizarEstadoRed();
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
      foto_grande: "Una foto es demasiado pesada. Prueba con otra.",
      // Entrega interna de cartas
      carta: "No se pudo identificar la carta que quieres enviar.",
      // Apertura automática (Fase 2)
      clave_publica: "No se pudo guardar tu clave de apertura automática en este dispositivo.",
      sin_clave_publica: "Esa persona todavía no tiene la apertura automática activada: deberás enviarle la llave como siempre.",
      llave_cifrada: "No se pudo preparar la apertura automática para esta carta; se enviará igual.",
      mensaje: "El mensaje es demasiado largo (máximo 280 caracteres).",
      estado: "No se pudo actualizar la carta recibida.",
      carta_no_encontrada: "Esa carta ya no existe o no es tuya.",
      usuario_no_encontrado: "No encontramos a ese usuario. Búscalo de nuevo.",
      a_ti_mismo: "No puedes enviarte una carta a ti mismo.",
      ya_entregada: "Ya le enviaste esta carta a esa persona.",
      programada_para: "La fecha de programación no es válida.",
      programada_para_lejos: "Solo se puede programar hasta dentro de un año."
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
      if (typeof navigator !== "undefined" && navigator.onLine === false && !opts.forzar) {
        return Promise.reject(new Error("Failed to fetch"));
      }
      var ctrl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, opts.timeout || 12000) : null;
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
        // La petición salió pero no sabemos si el servidor llegó a procesarla (corte o tiempo agotado).
        red.ambiguo = true;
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

  // --- Tema oscuro / claro ---
  // Misma lógica que js/tema.js (que corre antes de pintar para evitar el parpadeo): preferencia guardada
  // (carta-tema) o, si el usuario nunca eligió, el tema del sistema. Es independiente del modo ahorro.
  function temaGuardado() {
    try {
      var t = localStorage.getItem(TEMA);
      return t === "claro" || t === "oscuro" ? t : null;
    } catch (e) { return null; }
  }
  function temaDelSistema() {
    try {
      return window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "claro" : "oscuro";
    } catch (e) { return "oscuro"; }
  }
  function temaActual() { return temaGuardado() || temaDelSistema(); }
  function aplicarTema() {
    var t = temaActual();
    if (document.body) document.body.classList.toggle("tema-claro", t === "claro");
    document.documentElement.setAttribute("data-tema", t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", TEMA_COLOR[t]);
    return t;
  }
  function elegirTema(t) {
    if (t !== "claro" && t !== "oscuro") return temaActual();
    try { localStorage.setItem(TEMA, t); } catch (e) {}
    return aplicarTema();
  }

  // --- Tipografía (5 opciones) ---
  var LETRA = "carta-letra"; // "actual" | "normal" | "clasica" | "manuscrita" | "serif-suave"
  var LETRAS_VALIDAS = { actual: 1, normal: 1, clasica: 1, manuscrita: 1, "serif-suave": 1 };

  function letraGuardada() {
    try {
      var l = localStorage.getItem(LETRA);
      return LETRAS_VALIDAS[l] ? l : null;
    } catch (e) { return null; }
  }
  function letraActual() { return letraGuardada() || "actual"; }
  function aplicarLetra() {
    var l = letraActual();
    var clases = ["letra-actual", "letra-normal", "letra-clasica", "letra-manuscrita", "letra-serif-suave"];
    if (document.body) {
      for (var i = 0; i < clases.length; i++) {
        document.body.classList.toggle(clases[i], clases[i] === "letra-" + l);
      }
    }
    return l;
  }
  function elegirLetra(l) {
    if (!LETRAS_VALIDAS[l]) return letraActual();
    try { localStorage.setItem(LETRA, l); } catch (e) {}
    return aplicarLetra();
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

    var boton = document.getElementById("btn-ahorro");
    pintarTransitorio();
    actualizarBanner();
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

  // --- Banner de red fijo (sin conexión / conexión lenta / cartas pendientes) ---
  var bannerClave = "";
  function asegurarBanner() {
    var b = document.getElementById("banner-red");
    if (b) return b;
    b = document.createElement("div");
    b.id = "banner-red";
    b.className = "banner-red";
    b.setAttribute("role", "status");
    b.setAttribute("aria-live", "polite");
    b.hidden = true;
    b.innerHTML =
      '<div class="banner-red-texto"><strong id="banner-red-titulo"></strong><span id="banner-red-detalle"></span></div>' +
      '<button type="button" class="banner-red-boton" id="banner-red-reintentar" hidden>Reintentar ahora</button>';
    document.body.insertBefore(b, document.body.firstChild);
    b.querySelector("#banner-red-reintentar").addEventListener("click", reintentarAhora);
    return b;
  }

  function pendientesUsuario() {
    var u = "";
    try { u = localStorage.getItem(USUARIO) || ""; } catch (e) {}
    return cola.meta.filter(function (m) { return !m.usuario || m.usuario === u; });
  }

  function medirBanner(visible) {
    var b = document.getElementById("banner-red");
    document.body.classList.toggle("con-banner", !!visible);
    var alto = visible && b ? b.offsetHeight : 0;
    document.documentElement.style.setProperty("--banner-h", alto + "px");
  }

  function actualizarBanner() {
    if (!document.body) return;
    var b = asegurarBanner();
    var calidad = calidadConexion();
    var preferencia = null;
    try { preferencia = localStorage.getItem(AHORRO_PREFERENCIA); } catch (e) {}
    var pend = pendientesUsuario();
    var conError = pend.filter(function (m) { return m.estado === "error"; }).length;
    var porEnviar = pend.length - conError;
    var titulo = "", detalle = "", tipo = "", boton = false;

    if (calidad.offline) {
      tipo = "offline";
      titulo = "Sin conexión";
      detalle = porEnviar
        ? (porEnviar === 1
          ? "Tu carta pendiente se enviará sola cuando vuelva internet."
          : porEnviar + " cartas pendientes se enviarán solas cuando vuelva internet.")
        : "Puedes seguir escribiendo: tu borrador se guarda solo en este teléfono.";
      boton = true;
    } else if (conError) {
      tipo = "pendiente";
      titulo = conError === 1 ? "Una carta pendiente no se pudo enviar" : conError + " cartas pendientes no se pudieron enviar";
      detalle = "Entra en «Escribir» para verla y decidir qué hacer.";
    } else if (porEnviar) {
      tipo = "pendiente";
      titulo = cola.procesando
        ? "Enviando tu carta pendiente…"
        : (porEnviar === 1 ? "Tienes una carta pendiente de enviar" : "Tienes " + porEnviar + " cartas pendientes de enviar");
      if (!sesion()) detalle = "Inicia sesión para que se envíe.";
      else if (cola.procesando) detalle = "Con conexión lenta puede tardar un poco. No cierres la página.";
      else detalle = (cola.ultimoMensaje ? cola.ultimoMensaje + " " : "") + "Lo volveremos a intentar solos; también puedes probar ahora.";
      boton = !cola.procesando && !!sesion();
    } else if (modoAhorro && preferencia !== "on" && preferencia !== "off" && (calidad.lenta || calidad.saveData)) {
      tipo = "ahorro";
      titulo = calidad.lenta ? "Conexión lenta – modo ahorro activado" : "Ahorro de datos detectado – modo ahorro activado";
      detalle = "Para gastar menos datos no cargamos música ni extras hasta que los pidas.";
    }

    var clave = tipo + "|" + titulo + "|" + detalle + "|" + boton;
    if (clave !== bannerClave) {
      bannerClave = clave;
      b.className = "banner-red" + (tipo ? " tipo-" + tipo : "");
      b.querySelector("#banner-red-titulo").textContent = titulo;
      b.querySelector("#banner-red-detalle").textContent = detalle;
      var btn = b.querySelector("#banner-red-reintentar");
      btn.hidden = !boton;
      btn.disabled = false;
      btn.textContent = "Reintentar ahora";
    }
    b.hidden = !tipo;
    medirBanner(!!tipo);
  }

  function comprobarConexion() {
    return new Promise(function (resolve) {
      var ctrl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;
      fetch(API + "/api/health", { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
        .then(function (r) { if (timer) clearTimeout(timer); resolve(!!r.ok); })
        .catch(function () { if (timer) clearTimeout(timer); resolve(false); });
    });
  }

  function reintentarAhora() {
    var btn = document.getElementById("banner-red-reintentar");
    if (btn) { btn.disabled = true; btn.textContent = "Probando…"; }
    return comprobarConexion().then(function (ok) {
      if (!ok) {
        var det = document.getElementById("banner-red-detalle");
        if (det) det.textContent = "Todavía no hay conexión con el servidor. Lo intentaremos otra vez en unos segundos.";
        if (btn) { btn.disabled = false; btn.textContent = "Reintentar ahora"; }
        setTimeout(actualizarBanner, 4000);
        return null;
      }
      bannerClave = "";
      actualizarEstadoRed();
      cola.espera = esperaInicial();
      return procesarCola("manual", true).then(function () {
        var r = ruta();
        if (r === "/" || r === "/mis-cartas") route();
      });
    });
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
      ? [["/", "Sobres"], ["/escribir", "Escribir"], ["/mis-cartas", "Mis cartas"], ["/recibidas", "Recibidas"], ["/ajustes", "Ajustes"], ["/ayuda", "Ayuda"]]
      : [["/", "Sobres"], ["/entrar", "Entrar"], ["/registro", "Registro"], ["/ayuda", "Ayuda"]];
    if (logueado && soyAdmin) items.splice(4, 0, ["/panel", "Panel"]); // entre «Recibidas» y «Ajustes»
    var actual = ruta();
    $nav.hidden = false;
    $nav.classList.toggle("nav-admin", !!(logueado && soyAdmin));
    $nav.classList.toggle("nav-denso", items.length >= 5); // con 5 o más enlaces, letra y espacios más chicos para que quepan en móviles
    $nav.classList.toggle("nav-muy-denso", items.length >= 6); // con 6 o más (Recibidas incluida), todavía más compacto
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
          // Fase 2: en segundo plano, sin bloquear la navegación ni poder fallar la sesión.
          if (window.Llaves) window.Llaves.asegurar(api);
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
          // Fase 2: en segundo plano, sin bloquear la navegación ni poder fallar la sesión.
          if (window.Llaves) window.Llaves.asegurar(api);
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
          (m.respuesta_a ? '<p class="etiqueta-respuesta">↩ Esta carta es una respuesta a otra</p>' : "") +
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


  // --- Almacenamiento local (IndexedDB) ---
  // Mismo nombre que el Service Worker tenía reservado: carta-para-ti-pending-actions.
  //   • acciones:   cola de cartas ya CIFRADAS que no se pudieron enviar (id → acción).
  //   • borradores: borrador de «Escribir» (texto en claro, solo en este dispositivo; nunca se sube).
  var IDB_NOMBRE = "carta-para-ti-pending-actions";
  var IDB_ACCIONES = "acciones";
  var IDB_BORRADORES = "borradores";
  var idbPromesa = null;

  function abrirIDB() {
    if (idbPromesa) return idbPromesa;
    idbPromesa = new Promise(function (ok, ko) {
      if (!window.indexedDB) { ko(new Error("idb")); return; }
      var rq;
      try { rq = indexedDB.open(IDB_NOMBRE, 1); } catch (e) { ko(e); return; }
      rq.onupgradeneeded = function () {
        var db = rq.result;
        if (!db.objectStoreNames.contains(IDB_ACCIONES)) db.createObjectStore(IDB_ACCIONES, { keyPath: "id" });
        if (!db.objectStoreNames.contains(IDB_BORRADORES)) db.createObjectStore(IDB_BORRADORES, { keyPath: "clave" });
      };
      rq.onsuccess = function () {
        var db = rq.result;
        db.onversionchange = function () { db.close(); idbPromesa = null; };
        ok(db);
      };
      rq.onerror = function () { ko(rq.error || new Error("idb")); };
      rq.onblocked = function () { ko(new Error("idb")); };
    }).catch(function (e) { idbPromesa = null; throw e; });
    return idbPromesa;
  }

  function idbTx(almacen, modo, fn) {
    return abrirIDB().then(function (db) {
      return new Promise(function (ok, ko) {
        var resultado;
        try {
          var tx = db.transaction(almacen, modo);
          var rq = fn(tx.objectStore(almacen));
          if (rq) rq.onsuccess = function () { resultado = rq.result; };
          tx.oncomplete = function () { ok(resultado); };
          tx.onerror = tx.onabort = function () { ko(tx.error || new Error("idb")); };
        } catch (e) { ko(e); }
      });
    });
  }

  // --- Borrador de la carta (auto-guardado continuo) ---
  var BORRADOR_KEY = "carta-borrador";
  var BORRADOR_VIDA = 7 * 24 * 60 * 60 * 1000;
  var AUTOGUARDADO_MS = 10000; // entre 8 y 12 s

  function usuarioActual() {
    try { return localStorage.getItem(USUARIO) || ""; } catch (e) { return ""; }
  }

  function borradorVigente(b) {
    if (!b || typeof b !== "object") return null;
    if ((Date.now() - (b.ts || 0)) > BORRADOR_VIDA) return null;
    if (b.usuario && b.usuario !== usuarioActual()) return null; // el borrador de otra cuenta no se muestra
    return b;
  }

  /** Lectura rápida y síncrona (sessionStorage). */
  function leerBorrador() {
    try {
      var raw = sessionStorage.getItem(BORRADOR_KEY);
      if (!raw) return null;
      var b = borradorVigente(JSON.parse(raw));
      if (!b) sessionStorage.removeItem(BORRADOR_KEY);
      return b;
    } catch (e) { return null; }
  }

  /** Lectura duradera: IndexedDB (sobrevive a cerrar la app) y, si falla, sessionStorage. Devuelve el más reciente. */
  function leerBorradorDurable() {
    var rapido = leerBorrador();
    return idbTx(IDB_BORRADORES, "readonly", function (st) { return st.get("escribir"); }).then(function (b) {
      b = borradorVigente(b);
      if (b && rapido) return (b.ts || 0) >= (rapido.ts || 0) ? b : rapido;
      return b || rapido;
    }, function () { return rapido; });
  }

  function guardarBorradorCampos(f, extra) {
    try {
      if (!f) return null;
      var data = {
        clave: "escribir",
        destinatario: f.destinatario ? f.destinatario.value : "",
        texto: f.texto ? f.texto.value : "",
        whatsapp: f.whatsapp ? f.whatsapp.value : "",
        llave: f.llave ? f.llave.value : "",
        abrir: f.abrir ? f.abrir.value : "",
        fotos: f.fotos && f.fotos.files ? Math.min(f.fotos.files.length, 4) : 0,
        usuario: usuarioActual(),
        ts: Date.now(),
        pendienteEnvio: !!(extra && extra.pendienteEnvio)
      };
      // Si no queda nada escrito, no hay borrador que guardar (y se borra el anterior).
      if (!data.destinatario && !data.texto && !data.llave) { limpiarBorrador(); return null; }
      try { sessionStorage.setItem(BORRADOR_KEY, JSON.stringify(data)); } catch (e) {}
      idbTx(IDB_BORRADORES, "readwrite", function (st) { return st.put(data); }).catch(function () {});
      return data;
    } catch (e) { return null; }
  }

  /**
   * Auto-guardado del formulario: cada ~10 s si hubo cambios, al salir de un campo, al cambiar fecha/fotos
   * y cuando la página se oculta o se cierra. Se activa con iniciar() (después de restaurar el borrador).
   */
  function crearAutoguardado(f) {
    var sucio = false, timer = null, activo = false;
    function guardarYa() { if (!activo || !sucio) return; sucio = false; guardarBorradorCampos(f, null); }
    function marcar() { sucio = true; }
    function alCambiar() { sucio = true; guardarYa(); }
    function alOcultar() { if (document.visibilityState === "hidden") guardarYa(); }
    return {
      iniciar: function () {
        if (activo) return;
        activo = true;
        f.addEventListener("input", marcar);
        f.addEventListener("change", alCambiar);
        f.addEventListener("focusout", guardarYa);
        document.addEventListener("visibilitychange", alOcultar);
        window.addEventListener("pagehide", guardarYa);
        timer = setInterval(guardarYa, AUTOGUARDADO_MS);
      },
      guardarYa: guardarYa,
      marcarSucio: marcar,
      detener: function () {
        if (!activo) return;
        activo = false;
        clearInterval(timer);
        f.removeEventListener("input", marcar);
        f.removeEventListener("change", alCambiar);
        f.removeEventListener("focusout", guardarYa);
        document.removeEventListener("visibilitychange", alOcultar);
        window.removeEventListener("pagehide", guardarYa);
      }
    };
  }

  // Compatibilidad con módulos anteriores: ahora el guardado lo lleva crearAutoguardado().
  function programarGuardadoBorrador(f) { guardarBorradorCampos(f, null); }

  function limpiarBorrador() {
    try { sessionStorage.removeItem(BORRADOR_KEY); } catch (e) {}
    idbTx(IDB_BORRADORES, "readwrite", function (st) { return st.delete("escribir"); }).catch(function () {});
  }

  // --- Cola de acciones pendientes (crear carta) ---
  function nuevoId() { return "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function esperaInicial() { return modoAhorro ? 45000 : 20000; }
  function metaDe(a) {
    return { id: a.id, usuario: a.usuario || "", destinatario: a.destinatario || "", creado: a.creado, estado: a.estado || "pendiente", mensaje: a.mensaje || "" };
  }

  function suscribirCola(fn) {
    cola.oyentes.push(fn);
    return function () { cola.oyentes = cola.oyentes.filter(function (x) { return x !== fn; }); };
  }
  function notificarCola() {
    cola.oyentes.slice().forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  function colaCargar() {
    return idbTx(IDB_ACCIONES, "readonly", function (st) { return st.getAll(); }).then(function (lista) {
      cola.meta = (lista || []).sort(function (a, b) { return a.creado - b.creado; }).map(metaDe);
      cola.listo = true;
      notificarCola();
      actualizarBanner();
      if (cola.meta.length) programarReintentoCola(3000);
    }, function () { cola.listo = true; });
  }

  /** body = lo que se enviará a POST /api/cartas (ya cifrado). llave = para guardarla en «Mis cartas» al enviarse. */
  function colaAgregar(datos) {
    var accion = {
      id: nuevoId(),
      tipo: "crear-carta",
      creado: Date.now(),
      intentoTs: datos.intentoTs || Date.now(),
      usuario: usuarioActual(),
      destinatario: datos.body && datos.body.destinatario || "",
      llave: datos.llave || "",
      ambiguo: !!datos.ambiguo,
      intentos: 1,
      estado: "pendiente",
      mensaje: "",
      body: datos.body
    };
    return idbTx(IDB_ACCIONES, "readwrite", function (st) { return st.put(accion); }).then(function () {
      cola.meta.push(metaDe(accion));
      cola.espera = esperaInicial();
      cola.ultimoMensaje = "";
      notificarCola();
      actualizarBanner();
      registrarSync();
      programarReintentoCola();
      return accion.id;
    });
  }

  function colaListar() {
    var u = usuarioActual();
    return idbTx(IDB_ACCIONES, "readonly", function (st) { return st.getAll(); }).then(function (lista) {
      return (lista || []).filter(function (a) { return !a.usuario || a.usuario === u; })
        .sort(function (a, b) { return a.creado - b.creado; });
    }, function () { return []; });
  }

  function colaQuitar(id) {
    return idbTx(IDB_ACCIONES, "readwrite", function (st) { return st.delete(id); }).then(function () {
      cola.meta = cola.meta.filter(function (m) { return m.id !== id; });
      notificarCola();
      actualizarBanner();
    });
  }

  function colaActualizar(id, cambios) {
    return idbTx(IDB_ACCIONES, "readwrite", function (st) {
      var rq = st.get(id);
      rq.onsuccess = function () {
        if (!rq.result) return;
        var a = rq.result;
        for (var k in cambios) if (Object.prototype.hasOwnProperty.call(cambios, k)) a[k] = cambios[k];
        st.put(a);
      };
      return rq;
    }).then(function () {
      cola.meta = cola.meta.map(function (m) {
        if (m.id !== id) return m;
        var n = {}; for (var k in m) n[k] = m[k];
        if (cambios.estado) n.estado = cambios.estado;
        if (typeof cambios.mensaje === "string") n.mensaje = cambios.mensaje;
        return n;
      });
      notificarCola();
    });
  }

  /** Background Sync (solo Chrome/Android y similares): el SW avisa a la página abierta para que reintente. */
  function registrarSync() {
    try {
      if (navigator.serviceWorker && "SyncManager" in window) {
        navigator.serviceWorker.ready.then(function (reg) {
          return reg.sync.register("carta-enviar-pendientes");
        }).catch(function () {});
      }
    } catch (e) {}
  }

  function programarReintentoCola(retraso) {
    if (cola.timer) { clearTimeout(cola.timer); cola.timer = null; }
    if (!cola.meta.length || navigator.onLine === false) return; // sin red esperamos al evento «online»
    cola.timer = setTimeout(function () { cola.timer = null; procesarCola("temporizador"); }, retraso || cola.espera);
  }

  function guardarLlavePropia(idCarta, llave) {
    try {
      var mis = JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}");
      mis[idCarta] = llave;
      localStorage.setItem(MIS_LLAVES, JSON.stringify(mis));
      return true;
    } catch (e) { return false; }
  }

  /** Tras un corte a mitad de envío, el servidor pudo haber creado la carta: la buscamos antes de reenviar. */
  function buscarCartaYaCreada(accion) {
    if (!accion.ambiguo) return Promise.resolve(null);
    return api("/api/mis-cartas").then(function (lista) {
      var conocidas = {};
      try { conocidas = JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}"); } catch (e) {}
      var abre = Date.parse(accion.body.abre_en);
      var hallada = (Array.isArray(lista) ? lista : []).filter(function (c) {
        return !conocidas[c.id] &&
          c.destinatario === accion.body.destinatario &&
          Date.parse(c.abre_en) === abre &&
          Date.parse(c.creado) >= (accion.intentoTs || 0) - 10000;
      })[0];
      return hallada ? hallada.id : null;
    }).catch(function () { return null; });
  }

  function enviarAccion(id, forzar) {
    return idbTx(IDB_ACCIONES, "readonly", function (st) { return st.get(id); }).then(function (accion) {
      if (!accion) return { estado: "nada" };
      return buscarCartaYaCreada(accion).then(function (existente) {
        if (existente) return { estado: "ok", id: existente, accion: accion, yaEstaba: true };
        return api("/api/cartas", { method: "POST", body: accion.body, timeout: 45000, forzar: !!forzar })
          .then(function (res) { return { estado: "ok", id: res.id, accion: accion }; });
      });
    }).catch(function (e) {
      if (e && e.message === "Failed to fetch") return { estado: "red", ambiguo: !!e.ambiguo };
      if (e && e.status === 401) return { estado: "sesion" };
      if (e && (e.status === 429 || e.status >= 500)) return { estado: "servidor", mensaje: mensajeUsuario(e) };
      if (e && e.status) return { estado: "rechazada", mensaje: mensajeUsuario(e) };
      return { estado: "red", ambiguo: false }; // fallo local (p. ej. IndexedDB): se reintenta más tarde
    });
  }

  function procesarCola(motivo, forzar) {
    if (cola.procesando || !cola.meta.length) return Promise.resolve();
    if (navigator.onLine === false && !forzar) { actualizarBanner(); return Promise.resolve(); }
    if (!sesion()) { actualizarBanner(); return Promise.resolve(); }
    var u = usuarioActual();
    var ids = cola.meta.filter(function (m) {
      return m.estado !== "error" && (!m.usuario || m.usuario === u);
    }).map(function (m) { return m.id; });
    if (!ids.length) { actualizarBanner(); return Promise.resolve(); }

    cola.procesando = true;
    actualizarBanner();
    var enviadas = [];
    var detener = false;
    var cadena = Promise.resolve();
    ids.forEach(function (id) {
      cadena = cadena.then(function () {
        if (detener) return null;
        return enviarAccion(id, forzar).then(function (r) {
          if (r.estado === "ok") {
            guardarLlavePropia(r.id, r.accion.llave);
            enviadas.push({ id: r.id, destinatario: r.accion.destinatario, llave: r.accion.llave, yaEstaba: !!r.yaEstaba });
            cola.espera = esperaInicial();
            cola.ultimoMensaje = "";
            return colaQuitar(id);
          }
          if (r.estado === "red") {
            detener = true;
            cola.ultimoMensaje = "";
            return r.ambiguo ? colaActualizar(id, { ambiguo: true }).catch(function () {}) : null;
          }
          if (r.estado === "servidor") {
            detener = true;
            cola.ultimoMensaje = r.mensaje || "";
            return null;
          }
          if (r.estado === "sesion") { detener = true; return null; }
          if (r.estado === "rechazada") {
            // El servidor la rechazó: reintentar no sirve. Queda visible en «Escribir» para descartarla.
            return colaActualizar(id, { estado: "error", mensaje: r.mensaje || "" });
          }
          return null;
        });
      });
    });
    function fin() {
      cola.procesando = false;
      if (enviadas.length) {
        try { localStorage.removeItem(SOBRES_CACHE); } catch (e) {}
        limpiarCachePrivadaSW();
        avisarEnviadas(enviadas);
        var r = ruta();
        if (r === "/" || r === "/mis-cartas") route();
      }
      if (cola.meta.length && detener) cola.espera = Math.min(cola.espera * 2, 300000);
      programarReintentoCola();
      actualizarBanner();
    }
    return cadena.then(fin, function () { fin(); });
  }

  // --- Avisos al usuario cuando se envía una carta pendiente ---
  function cerrarAviso() {
    var el = document.getElementById("aviso-app");
    if (el) el.remove();
  }
  function mostrarAviso(texto, acciones) {
    cerrarAviso();
    var el = document.createElement("div");
    el.id = "aviso-app";
    el.className = "aviso-app";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    var p = document.createElement("p");
    p.textContent = texto;
    var fila = document.createElement("div");
    fila.className = "aviso-app-acciones";
    (acciones || []).concat([{ texto: "Cerrar" }]).forEach(function (a, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = i === 0 && acciones && acciones.length ? "btn" : "btn sec";
      b.textContent = a.texto;
      b.addEventListener("click", function () { cerrarAviso(); if (a.fn) a.fn(); });
      fila.appendChild(b);
    });
    el.appendChild(p);
    el.appendChild(fila);
    document.body.appendChild(el);
  }

  function avisarEnviadas(enviadas) {
    var una = enviadas.length === 1 ? enviadas[0] : null;
    var texto = una
      ? (una.yaEstaba
        ? "Tu carta pendiente ya había llegado al servidor. Aquí tienes su enlace y su llave."
        : "Se envió la carta que tenías pendiente" + (una.destinatario ? " (para " + una.destinatario + ")" : "") + ".")
      : "Se enviaron " + enviadas.length + " cartas que tenías pendientes.";
    mostrarAviso(texto, [{ texto: una ? "Ver enlace y llave" : "Ver enlaces y llaves", fn: function () { abrirCartasEnviadas(enviadas); } }]);
  }

  function abrirCartasEnviadas(enviadas) {
    var previo = document.getElementById("panel-enviadas");
    if (previo) previo.remove();
    var panel = document.createElement("div");
    panel.id = "panel-enviadas";
    panel.className = "panel-reporte";
    var items = enviadas.map(function (c, i) {
      var enlace = enlaceCarta(c.id);
      var waEnlace = "https://wa.me/?text=" + encodeURIComponent("Te escribí una carta. Ábrela aquí: " + enlace);
      var waLlave = "https://wa.me/?text=" + encodeURIComponent("La llave para abrir tu carta es: " + c.llave);
      return '<div class="enviada" data-i="' + i + '">' +
        (c.destinatario ? '<p class="sub"><strong>Para ' + esc(c.destinatario) + "</strong></p>" : "") +
        '<p class="dato"><span class="etiqueta">Enlace</span><br><a href="' + esc(enlace) + '">' + esc(enlace) + "</a></p>" +
        '<p class="dato"><span class="etiqueta">Llave</span><br><code>' + esc(c.llave) + "</code></p>" +
        '<div class="acciones acciones-compactas">' +
        '<button type="button" class="btn" data-acc="enlace">Copiar enlace</button>' +
        '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(waEnlace) + '">WhatsApp: enlace</a>' +
        '<button type="button" class="btn sec" data-acc="llave">Copiar llave</button>' +
        '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(waLlave) + '">WhatsApp: llave</a>' +
        "</div></div>";
    }).join("");
    panel.innerHTML =
      '<div class="panel-reporte-caja">' +
      '<button type="button" class="panel-reporte-cerrar" aria-label="Cerrar">×</button>' +
      '<p class="kicker">enviada</p>' +
      '<h2 class="titulo-reporte">' + (enviadas.length === 1 ? "Tu carta ya salió" : "Tus cartas ya salieron") + "</h2>" +
      '<p class="sub aviso-critico">Manda el enlace por un canal y la llave por <strong>otro</strong>. Sin la llave nadie puede leerla.</p>' +
      items + '<p class="pista" id="enviadas-aviso" hidden></p></div>';
    document.body.appendChild(panel);
    var aviso = panel.querySelector("#enviadas-aviso");
    function cerrar() { panel.remove(); }
    panel.querySelector(".panel-reporte-cerrar").addEventListener("click", cerrar);
    panel.addEventListener("click", function (e) {
      if (e.target === panel) { cerrar(); return; }
      var b = e.target.closest ? e.target.closest("button[data-acc]") : null;
      if (!b) return;
      var c = enviadas[Number(b.parentNode.parentNode.getAttribute("data-i"))];
      if (!c) return;
      aviso.hidden = false;
      if (b.getAttribute("data-acc") === "enlace") copiarTexto(enlaceCarta(c.id), aviso, "Enlace copiado. Envíalo por separado de la llave.");
      else copiarTexto(c.llave, aviso, "Llave copiada. Envíala por separado del enlace.");
    });
  }


  // --- Carga diferida de módulos de ruta ---
  // Cada módulo (js/modulos/<nombre>.min.js) exporta CartaModulos[nombre].montar(core) → vistas.
  // Inicio y carta del destinatario siguen en este archivo: son el camino crítico y cargarlos aparte
  // añadiría un viaje extra en conexiones lentas.
  var MODULOS_V = "20";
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
      cargarModulo: cargarModulo,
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
      Llaves: function () { return window.Llaves; },
      leerBorrador: leerBorrador,
      leerBorradorDurable: leerBorradorDurable,
      guardarBorradorCampos: guardarBorradorCampos,
      programarGuardadoBorrador: programarGuardadoBorrador,
      crearAutoguardado: crearAutoguardado,
      limpiarBorrador: limpiarBorrador,
      colaAgregar: colaAgregar,
      colaListar: colaListar,
      colaQuitar: colaQuitar,
      colaPendientes: function () { return pendientesUsuario().length; },
      colaProcesando: function () { return cola.procesando; },
      colaReintentar: function () { return reintentarAhora(); },
      suscribirCola: suscribirCola,
      limpiarCachePrivadaSW: limpiarCachePrivadaSW,
      setLimpiar: function (fn) { limpiar = fn; },
      getLimpiar: function () { return limpiar; },
      route: function () { return route(); },
      ruta: ruta,
      abrirReporte: function () { return abrirReporte(); },
      abrirIdea: function () { return abrirIdea(); },
      setSoyAdmin: function (v) { soyAdmin = v; },
      getModoAhorro: function () { return modoAhorro; },
      calidadConexion: calidadConexion,
      tema: { actual: temaActual, guardado: temaGuardado, elegir: elegirTema },
      letra: { actual: letraActual, elegir: elegirLetra, guardada: letraGuardada }
    };
  }


  function route() {
    rutaGen++;
    var gen = rutaGen;
    if (cola.meta.length && sesion() && !cola.procesando) programarReintentoCola(2500);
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
      else if (r === "/recibidas") p = cargarModulo("recibidas").then(function (m) { return protegida(m.vistaRecibidas)(); });
      else if (r === "/ajustes") p = cargarModulo("ajustes").then(function (m) { return protegida(m.vistaAjustes)(); });
      else if (r === "/panel") p = cargarModulo("ajustes").then(function (m) { return protegida(m.vistaPanel)(); });
      else if (r === "/ayuda") p = cargarModulo("ayuda").then(function (m) { return m.vistaAyuda(); });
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
    // Esperamos un momento: justo al volver la señal suele estar inestable.
    if (cola.meta.length) programarReintentoCola(1500);
    else {
      var b = leerBorrador();
      if (b && b.pendienteEnvio) feedbackRed("Conexión recuperada. Tienes un borrador pendiente en Escribir.");
    }
  });
  window.addEventListener("offline", actualizarEstadoRed);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && cola.meta.length) programarReintentoCola(1000);
  });
  window.addEventListener("resize", function () { medirBanner(document.body.classList.contains("con-banner")); });
  if (navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener("message", function (ev) {
      if (ev.data && ev.data.type === "FLUSH_PENDING" && cola.meta.length) programarReintentoCola(500);
    });
  }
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

  aplicarTema(); // clase tema-claro en <body> antes de la primera ruta
  aplicarLetra();
  window.addEventListener("storage", function (ev) {
    if (ev.key === TEMA) aplicarTema();
    if (ev.key === LETRA) aplicarLetra();
  }); // otra pestaña cambió el tema o la tipografía
  try {
    var mqClaro = window.matchMedia("(prefers-color-scheme: light)");
    var alCambiarSistema = function () { if (!temaGuardado()) aplicarTema(); }; // solo si el usuario no eligió
    if (mqClaro.addEventListener) mqClaro.addEventListener("change", alCambiarSistema);
    else if (mqClaro.addListener) mqClaro.addListener(alCambiarSistema);
  } catch (e) {}
  publicarCore(); // antes de la primera ruta: los módulos de ruta reciben window.CartaCore
  window.addEventListener("hashchange", route);
  asegurarCielo();
  actualizarEstadoRed();
  // Fase 2: si ya hay sesión en este dispositivo (recarga, cuenta creada antes de esta fase…),
  // se asegura el par de claves sin bloquear el arranque ni la primera ruta.
  if (sesion() && window.Llaves) window.Llaves.asegurar(api);
  route();
  colaCargar(); // carga las cartas pendientes de envíos anteriores y reintenta si hay red
})();
