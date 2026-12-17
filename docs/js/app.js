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
      : [["/", "Sobres"], ["/entrar", "Entrar"], ["/registro", "Registro"]];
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
      return sincronizarReloj().then(function (h) {
        $app.innerHTML =
          '<section class="pantalla">' +
          '<p class="kicker">con amor</p><h1>Para ti</h1>' +
          '<p class="sub">Estos sobres se abren a medianoche del 31 de diciembre de 2026, hora de Cuba.</p>' +
          '<div class="cuenta" id="cuenta"></div>' +
          '<p class="sub">Inicia sesión para ver tus cartas</p>' +
          '<div class="acciones"><a class="btn" href="#/entrar">Entrar</a>' +
          '<a class="btn sec" href="#/registro">Crear una cuenta</a></div>' +
          '<p class="ayuda-enlace"><a href="#/ayuda">¿Cómo funciona?</a></p></section>';
        var el = document.getElementById("cuenta");
        if (new Date(h.abre_en).getTime() <= ahora()) {
          el.innerHTML = '<p class="sub">Ya se pueden abrir</p>';
          return;
        }
        limpiar = cuenta(el, h.abre_en);
      });
    }
    return sincronizarReloj().then(function (h) {
      return api("/api/sobres").then(function (sobres) {
        if (!sobres.length) {
          $app.innerHTML =
            '<section class="pantalla">' +
            '<p class="kicker">con amor</p><h1>Para ti</h1>' +
            '<p class="sub">Todavía no tienes sobres.</p>' +
            '<div class="acciones"><a class="btn" href="#/escribir">Crear tu primer sobre</a></div>' +
            '<p class="ayuda-enlace"><a href="#/ayuda">¿Cómo funciona?</a></p></section>';
          return;
        }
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
      '<p class="fallo" id="err" hidden></p><button type="submit">Entrar</button></form>' +
      '<p class="ayuda-enlace"><a href="#/registro">Crear una cuenta</a></p></section>';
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
          localStorage.setItem(TOKEN, r.token);
          localStorage.setItem(USUARIO, r.usuario);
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

  function resizeImagen(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var max = 900, s = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement("canvas");
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        var data = c.toDataURL("image/jpeg", 0.6);
        if (data.length > 150000) data = c.toDataURL("image/jpeg", 0.5);
        if (data.length > 150000) data = c.toDataURL("image/jpeg", 0.4);
        resolve(data);
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }

  // Convierte "YYYY-MM-DDTHH:MM" (hora de Cuba) a ISO UTC, calculando el desfase con Intl.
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

  function copiarTexto(texto, aviso) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(texto).then(function () { aviso.textContent = "Copiado"; })
        .catch(function () { aviso.textContent = "Cópialo a mano: " + texto; });
    }
    aviso.textContent = "Cópialo a mano: " + texto;
    return Promise.resolve();
  }

  // Llamar siempre directamente desde el clic (requisito de iOS).
  function compartir(datos, copia, aviso) {
    if (navigator.share) {
      navigator.share(datos).then(function () { aviso.hidden = true; })
        .catch(function () { copiarTexto(copia, aviso); });
      aviso.hidden = false;
      return;
    }
    aviso.hidden = false;
    copiarTexto(copia, aviso);
  }

  function vistaEscribir() {
    $app.innerHTML =
      '<section class="pantalla"><p class="kicker">nueva</p><h1>Escribir una carta</h1>' +
      '<form id="f" class="form">' +
      '<label>Para<input name="destinatario" maxlength="60" required></label>' +
      '<label>Tu carta<textarea name="texto" maxlength="1500" rows="10" required></textarea></label>' +
      '<label>Fotos (hasta 4)<input name="fotos" type="file" accept="image/*" multiple></label>' +
      '<label>Tu WhatsApp para las respuestas (opcional)<input name="whatsapp" inputmode="tel" maxlength="20" placeholder="53 + número"></label>' +
      '<label>Llave<div class="fila"><input name="llave" minlength="8" maxlength="80" required>' +
      '<button type="button" class="sec" id="gen">Generar</button></div></label>' +
      '<p class="pista">La llave no se guarda en el servidor. Mándasela tú a la persona por separado.</p>' +
      '<label>Abrir el (hora de Cuba)<input type="datetime-local" name="abrir"></label>' +
      '<div class="fila"><button type="button" class="sec" id="med">Medianoche del 31</button>' +
      '<button type="button" class="sec" id="ya">Abrir al crear</button></div>' +
      '<p class="pista" id="fechaTxt">Sin fecha: se abre en cuanto alguien ponga la llave.</p>' +
      '<p class="fallo" id="err" hidden></p><button type="submit" id="crear">Crear carta</button>' +
      '<div id="progreso" hidden><p class="pista" id="progTxt"></p><progress id="prog" max="100" value="0"></progress></div>' +
      '</form><div id="listo"></div></section>';
    var f = document.getElementById("f");
    var err = document.getElementById("err");
    var fechaTxt = document.getElementById("fechaTxt");
    var prog = document.getElementById("prog");
    var progTxt = document.getElementById("progTxt");
    var progreso = document.getElementById("progreso");

    function pintarFecha() {
      var iso = cubaAISO(f.abrir.value);
      fechaTxt.textContent = iso ? "Se abre: " + textoCuba(iso) : "Sin fecha: se abre en cuanto alguien ponga la llave.";
    }
    f.abrir.addEventListener("input", pintarFecha);
    document.getElementById("med").addEventListener("click", function () {
      f.abrir.value = "2027-01-01T00:00";
      pintarFecha();
    });
    document.getElementById("ya").addEventListener("click", function () {
      f.abrir.value = "";
      pintarFecha();
    });
    document.getElementById("gen").addEventListener("click", function () { f.llave.value = Caja.generarLlave(); });

    f.addEventListener("submit", function (e) {
      e.preventDefault();
      err.hidden = true;
      var dest = f.destinatario.value.trim();
      var parrafos = f.texto.value.split(/\n+/).map(function (p) { return p.trim(); }).filter(Boolean);
      var llave = Caja.normalizarLlave(f.llave.value);
      if (llave.length < 8) { err.textContent = "La llave debe tener al menos 8 caracteres."; err.hidden = false; return; }
      var wa = String(f.whatsapp.value || "").replace(/\D/g, "");
      if (wa && (wa.length < 8 || wa.length > 15)) { err.textContent = "El WhatsApp debe tener entre 8 y 15 números, con el código de país (53 para Cuba)."; err.hidden = false; return; }
      var abreEn = null;
      if (f.abrir.value) {
        abreEn = cubaAISO(f.abrir.value);
        if (!abreEn || new Date(abreEn).getTime() <= ahora()) {
          err.textContent = "La fecha ya pasó o no es válida. Elige una fecha futura.";
          err.hidden = false;
          return;
        }
      }
      var archivos = Array.prototype.slice.call(f.fotos.files || [], 0, 4);
      var total = archivos.length + 1;
      var paso = 0;
      var sobre = null;
      var fotos = [];
      function avance(txt) {
        paso++;
        prog.value = Math.round(paso / total * 100);
        progTxt.textContent = txt;
      }
      var boton = document.getElementById("crear");
      boton.disabled = true; boton.textContent = "Cifrando…";
      progreso.hidden = false; prog.value = 0;
      progTxt.textContent = "Preparando la carta…";

      var cadena = Caja.cifrarTexto(llave, JSON.stringify({ titulo: "Para " + dest, parrafos: parrafos }))
        .then(function (r) { sobre = r; avance("Preparando fotos… 0 de " + archivos.length); });
      archivos.forEach(function (file) {
        cadena = cadena.then(function () { return resizeImagen(file); })
          .then(function (url) { return Caja.cifrarTexto(llave, url); })
          .then(function (pack) {
            fotos.push(pack);
            avance("Preparando fotos… " + fotos.length + " de " + archivos.length);
          });
      });

      cadena
        .then(function () {
          return api("/api/cartas", { method: "POST", body: { destinatario: dest, abre_en: abreEn, whatsapp: wa, sobre: sobre, fotos: fotos } })
            .then(function (res) {
              var mis = JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}");
              mis[res.id] = { llave: llave, destinatario: dest };
              localStorage.setItem(MIS_LLAVES, JSON.stringify(mis));
              var enlace = location.origin + location.pathname + "#/carta/" + res.id;
              document.getElementById("listo").innerHTML =
                '<div class="aviso">Carta creada.<br>Enlace: <a href="' + esc(enlace) + '">' + esc(enlace) + "</a><br>Llave: <b>" + esc(llave) + "</b>" +
                '<div class="acciones"><button type="button" class="sec" id="sh-enlace">Compartir enlace</button>' +
                '<button type="button" class="sec" id="sh-llave">Compartir llave</button></div>' +
                '<p class="pista" id="copiado" hidden></p></div>';
              var aviso = document.getElementById("copiado");
              document.getElementById("sh-enlace").addEventListener("click", function () {
                compartir({ title: "Una carta para ti", text: "Te escribí una carta. Ábrela aquí:", url: enlace }, enlace, aviso);
              });
              document.getElementById("sh-llave").addEventListener("click", function () {
                compartir({ title: "Llave de tu carta", text: "La llave para abrir tu carta es: " + llave }, llave, aviso);
              });
              f.reset();
              pintarFecha();
            });
        })
        .catch(function (x) {
          err.textContent = x.status === 401 ? "Tu sesión caducó. Vuelve a entrar." : "No se pudo guardar la carta. Revisa tu conexión.";
          err.hidden = false;
        })
        .then(function () {
          boton.disabled = false; boton.textContent = "Crear carta";
          progreso.hidden = true;
        });
    });
  }

  function vistaMisCartas() {
    return api("/api/mis-cartas").then(function (cartas) {
      var mis = JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}");
      $app.innerHTML =
        '<section class="pantalla"><p class="kicker">tus cartas</p><h1>Mis cartas</h1>' +
        (cartas.length ? '<ul class="lista">' + cartas.map(function (c) {
          var guardada = mis[c.id];
          return "<li><b>" + esc(c.destinatario) + "</b><small>" +
            (new Date(c.abre_en) > ahora() ? "Se abre " + new Date(c.abre_en).toLocaleString("es") : "Abierta") +
            '</small><div class="acciones"><a class="btn sec" href="#/carta/' + esc(c.id) + '">Ver</a>' +
            (guardada ? '<button class="sec" data-llave="' + esc(c.id) + '" type="button">Ver llave</button>' : "") +
            '<button class="sec" data-borrar="' + esc(c.id) + '" type="button">Borrar</button></div>' +
            '<p class="fallo" data-llave-muestra="' + esc(c.id) + '" hidden></p></li>';
        }).join("") + "</ul>" : '<p class="sub">Todavía no has creado cartas.</p>') +
        "</section>";
      $app.querySelectorAll("[data-llave]").forEach(function (b) {
        b.addEventListener("click", function () {
          var id = b.getAttribute("data-llave");
          var p = $app.querySelector('[data-llave-muestra="' + id + '"]');
          p.textContent = "Llave: " + ((mis[id] || {}).llave || "");
          p.style.color = "var(--texto)";
          p.hidden = false;
        });
      });
      $app.querySelectorAll("[data-borrar]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (!confirm("¿Borrar esta carta? No se puede deshacer.")) return;
          var id = b.getAttribute("data-borrar");
          api("/api/cartas/" + encodeURIComponent(id), { method: "DELETE" })
            .then(function () { delete mis[id]; localStorage.setItem(MIS_LLAVES, JSON.stringify(mis)); return route(); })
            .catch(function () { alert("No se pudo borrar."); });
        });
      });
    });
  }

  function vistaAjustes() {
    $app.innerHTML =
      '<section class="pantalla"><p class="kicker">cuenta</p><h1>Ajustes</h1>' +
      '<p class="sub">Conectada como <b>' + esc(localStorage.getItem(USUARIO) || "") + "</b></p>" +
      '<form id="f" class="form"><label>Contraseña actual<input name="actual" type="password" required maxlength="200"></label>' +
      '<label>Contraseña nueva (mínimo 10)<input name="nueva" type="password" required minlength="10" maxlength="200"></label>' +
      '<p class="fallo" id="err" hidden></p><button type="submit">Cambiar contraseña</button></form>' +
      '<div class="acciones"><a class="btn sec" href="#/ayuda">Guía de la web</a><button class="sec" id="salir" type="button">Cerrar sesión</button></div></section>';
    var f = document.getElementById("f"), err = document.getElementById("err");
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      err.hidden = true;
      api("/api/clave", { method: "POST", body: { actual: f.actual.value, nueva: f.nueva.value } })
        .then(function (r) { localStorage.setItem(TOKEN, r.token); f.reset(); alert("Contraseña cambiada."); })
        .catch(function (x) {
          err.textContent = x.status === 401 ? "La contraseña actual no es correcta." : "No se pudo cambiar. Usa al menos 10 caracteres.";
          err.hidden = false;
        });
    });
    api("/api/panel").then(function () {
      var ac = $app.querySelector(".acciones");
      if (ac) ac.insertAdjacentHTML("afterbegin", '<a class="btn sec" href="#/panel">Panel</a>');
    }).catch(function () {});
    document.getElementById("salir").addEventListener("click", function () {
      api("/api/logout", { method: "POST" }).catch(function () {}).then(function () {
        localStorage.removeItem(TOKEN);
        localStorage.removeItem(USUARIO);
        location.hash = "#/";
      });
    });
  }


  function vistaAyuda() {
    var sec = function (titulo, cuerpo) {
      return '<details class="ayuda-item"><summary>' + titulo + '</summary><div class="ayuda-cuerpo">' + cuerpo + "</div></details>";
    };
    $app.innerHTML =
      '<section class="pantalla"><p class="kicker">guía</p><h1>Cómo funciona</h1>' +
      '<p class="sub">Toca cada tema para ver los detalles.</p>' +
      sec("Los sobres", "<p>Son cinco cartas cerradas. Se abren a medianoche del 31 de diciembre de 2026, hora de Cuba. La hora la marca el servidor, no tu teléfono.</p><p>La portada muestra los sobres en orden al azar y la cuenta atrás hasta la apertura.</p>") +
      sec("Abrir una carta", "<p>Toca el sobre con tu nombre. Cuando ya se pueda abrir, escribe la llave que te dieron. Sin la llave no se lee nada.</p><p>Si la llave es incorrecta, lo verás al momento. Cada intento fallido espera un poco más.</p><p>Mientras no cierres la pestaña, no tendrás que volver a escribirla.</p>") +
      sec("Responder por WhatsApp", "<p>Si la carta trae número, aparece el botón de WhatsApp dentro de la carta, abierta.</p>") +
      sec("Brindar", "<p>El botón «Brindar · Feliz 2027» muestra el brindis a pantalla completa. Toca la pantalla para cerrarlo.</p>") +
      sec("Música", "<p>El botón ♪ de arriba a la derecha pone la música en bucle. Toca ❚❚ para pausarla. Tu navegador puede pedir permiso la primera vez.</p>") +
      sec("Escribir una carta", "<p>Hace falta tener usuario. Escribe para quién es, tu carta (hasta 1500 caracteres; cada renglón es un párrafo) y, si quieres, hasta 4 fotos.</p><p>Pon una <b>llave</b> de al menos 8 caracteres. Si no se te ocurre una, toca «Generar».</p><p>Puedes poner tu WhatsApp para que te respondan (opcional, con código de país: 53 para Cuba).</p><p>Si marcas «programar», la carta se abre a medianoche del 31 de diciembre. Si no, se abre en cuanto alguien ponga la llave.</p>") +
      sec("Enviar el enlace y la llave", "<p>Al crear la carta aparecen el enlace y la llave. Mándaselos a la persona <b>por separado</b>: por ejemplo, el enlace por un chat y la llave por otro. Si van juntos, quien los reciba puede leer la carta de una vez.</p>") +
      sec("Mis cartas", "<p>Aquí están las cartas que creaste. Puedes verlas, ver su llave (solo en el navegador donde la creaste) o borrarlas. Borrar no se puede deshacer.</p>") +
      sec("Cambiar la contraseña", "<p>En Ajustes. Pide la contraseña actual y la nueva (mínimo 10 caracteres). Al cambiarla se cierran las demás sesiones.</p>") +
      sec("Privacidad", "<p>El texto y las fotos se cifran en tu navegador antes de salir. El servidor solo guarda bloques cifrados.</p><p>Trata la llave como una contraseña: quien la tenga y tenga el enlace puede leer la carta.</p>") +
      sec("Problemas comunes", "<p><b>«No hay conexión»:</b> revisa tu internet y vuelve a intentar.</p><p><b>«Esa llave no abre esta carta»:</b> revisa que esté escrita igual, sin errores de acentos o guiones.</p><p><b>«Demasiados intentos»:</b> espera unos 15 minutos.</p><p><b>No veo el botón de WhatsApp:</b> la carta no tiene número.</p>") +
      '<div class="acciones"><a class="btn sec" href="#/">Volver a los sobres</a></div></section>';
  }

  function vistaPanel() {
    return api("/api/panel").then(function (p) {
      var tarjeta = function (t, filas) {
        return '<div class="tarjeta"><h2>' + esc(t) + "</h2>" +
          filas.map(function (f) { return "<p>" + esc(f[0]) + ': <b>' + esc(f[1]) + "</b></p>"; }).join("") + "</div>";
      };
      var pct = p.espacio.porcentajeVolumen;
      var aviso = pct >= 80 ? '<p class="aviso">El volumen va al ' + esc(pct) + " %. Conviene ampliarlo o hacer copia.</p>" : "";
      $app.innerHTML =
        '<section class="pantalla"><p class="kicker">administración</p><h1>Panel</h1>' + aviso +
        '<div class="tarjetas">' +
        tarjeta("Cartas", [["Total", p.cartas.total], ["Sobres iniciales", p.cartas.sobres], ["Creadas desde la web", p.cartas.libres],
          ["Creadas hoy", p.cartas.creadasHoy], ["Últimos 7 días", p.cartas.creadasSemana]]) +
        tarjeta("Aperturas", [["Ya abiertas", p.aperturas.abiertas], ["Pendientes", p.aperturas.pendientes],
          ["Días para la apertura", p.aperturas.diasParaApertura]]) +
        tarjeta("Espacio", [["Base de datos", (p.espacio.bytesBase / 1048576).toFixed(1) + " MB"],
          ["Volumen", p.espacio.limiteVolumenMB + " MB"], ["Usado", pct + " %"]]) +
        tarjeta("Seguridad", [["Intentos fallidos (24 h)", p.seguridad.intentosFallidos24h], ["Sesiones activas", p.seguridad.sesionesActivas]]) +
        '</div><div class="acciones"><a class="btn sec" href="#/ajustes">Volver a Ajustes</a></div></section>';
    }, function (e) {
      $app.innerHTML = e.status === 403
        ? '<section class="pantalla"><h1>Sin permiso</h1><p class="sub">Esta pantalla es solo para el administrador.</p></section>'
        : errorHTML(e);
    });
  }

  // ---------- Router ----------

  var rutas = [
    [/^\/$/, function () { return vistaInicio(); }],
    [/^\/entrar$/, function () { return vistaEntrar(); }],
    [/^\/registro$/, function () { return vistaRegistro(); }],
    [/^\/escribir$/, protegida(function () { return vistaEscribir(); })],
    [/^\/mis-cartas$/, protegida(function () { return vistaMisCartas(); })],
    [/^\/ajustes$/, protegida(function () { return vistaAjustes(); })],
    [/^\/ayuda$/, function () { return vistaAyuda(); }],
    [/^\/panel$/, protegida(function () { return vistaPanel(); })],
    [/^\/carta\/([A-Za-z0-9_-]{1,40})$/, function (id) { return vistaCarta(id); }]
  ];

  function route() {
    if (limpiar) { limpiar(); limpiar = null; }
    var p = ruta();
    renderNav();
    window.scrollTo(0, 0);
    for (var i = 0; i < rutas.length; i++) {
      var m = rutas[i][0].exec(p);
      if (m) {
        return Promise.resolve()
          .then(function () { return rutas[i][1].apply(null, m.slice(1)); })
          .catch(function (e) { $app.innerHTML = errorHTML(e); });
      }
    }
    $app.innerHTML = errorHTML(new Error("Esta página no existe."));
    return Promise.resolve();
  }

  // Música
  var audio = document.getElementById("musica");
  var btnMusica = document.getElementById("btn-musica");
  btnMusica.addEventListener("click", function () {
    if (audio.paused) { audio.play().catch(function () {}); btnMusica.textContent = "❚❚"; }
    else { audio.pause(); btnMusica.textContent = "♪"; }
  });

  window.addEventListener("hashchange", route);
  route();
})();
