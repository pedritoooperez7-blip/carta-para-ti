/** Entregar: modal «Enviar a un usuario de Carta para ti» (contactos + búsqueda + mensaje + programar).
 * Fase 4: contactos frecuentes. Fase 5: campo opcional de fecha/hora para programar la entrega.
 * Si se elige una fecha futura, la carta solo aparece en «Recibidas» del destinatario cuando llegue.
 * Fase 2 (llave cifrada) y el resto se mantienen igual.
 * Uso: core.cargarModulo("entregar").then(function (m) { m.abrirModal({ cartaId, nombreSobre, abridor, onEnviado }); });
 */
(function () {
  window.CartaModulos = window.CartaModulos || {};
  window.CartaModulos.entregar = {
    nombre: "entregar",
    version: 3,
    montar: function (core) {
      "use strict";
      var api = core.api;
      var mensajeUsuario = core.mensajeUsuario;
      var MIN_BUSQUEDA = 3;
      var MAX_MENSAJE = 280;
      var ESPERA_BUSQUEDA = 350; // ms tras dejar de teclear, para no saturar el límite de búsquedas

      function llaveDe(cartaId) {
        try {
          var mis = JSON.parse(localStorage.getItem(core.MIS_LLAVES) || "{}");
          return mis && typeof mis[cartaId] === "string" ? mis[cartaId] : "";
        } catch (x) { return ""; }
      }

      function cerrarModal() {
        var viejo = document.getElementById("panel-entrega");
        if (viejo && viejo._cerrar) viejo._cerrar();
      }

      function abrirModal(opts) {
        opts = opts || {};
        cerrarModal();
        var cartaId = String(opts.cartaId || "");
        var nombreSobre = String(opts.nombreSobre || "").trim();
        // El botón que abrió el modal suele estar deshabilitado mientras carga este módulo, y entonces
        // activeElement ya es <body>: por eso los llamadores pasan opts.abridor para devolverle el foco.
        var abridor = opts.abridor || document.activeElement;
        var seleccionado = null;
        var busquedaN = 0;
        var timer = null;
        var enviando = false;

        var panel = document.createElement("div");
        panel.id = "panel-entrega";
        panel.className = "panel-reporte panel-entrega";
        panel.innerHTML =
          '<div class="panel-reporte-caja" role="dialog" aria-modal="true" aria-labelledby="ent-titulo">' +
          '<button type="button" class="panel-reporte-cerrar" id="ent-cerrar" aria-label="Cerrar">×</button>' +
          '<div id="ent-form">' +
          '<p class="kicker">enviar</p>' +
          '<h2 class="titulo-reporte" id="ent-titulo">Enviar a un usuario</h2>' +
          '<p class="sub">La carta para <strong id="ent-sobre"></strong> aparecerá en «Recibidas» de esa persona. ' +
          'Seguirá necesitando la llave: envíasela tú por otro canal.</p>' +
          '<div id="ent-paso-buscar">' +
          '<div id="ent-contactos-caja" hidden>' +
          '<p class="rep-label">Contactos frecuentes</p>' +
          '<ul id="ent-contactos" class="ent-resultados" aria-label="Contactos frecuentes"></ul>' +
          '</div>' +
          '<label class="rep-label" for="ent-buscar">Nombre de usuario' +
          '<input id="ent-buscar" type="search" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="60" ' +
          'placeholder="Escribe al menos ' + MIN_BUSQUEDA + ' letras" aria-describedby="ent-busqueda-msg"></label>' +
          '<ul id="ent-resultados" class="ent-resultados" aria-label="Usuarios encontrados"></ul>' +
          '<p class="pista" id="ent-busqueda-msg" role="status" aria-live="polite"></p>' +
          '</div>' +
          '<p class="ent-elegido" id="ent-elegido" hidden>Para: <strong id="ent-elegido-nombre"></strong> ' +
          '<button type="button" class="enlace-boton" id="ent-cambiar">Cambiar</button></p>' +
          '<label class="rep-label" for="ent-mensaje">Mensaje (opcional)' +
          '<textarea id="ent-mensaje" rows="3" maxlength="' + MAX_MENSAJE + '" placeholder="Unas palabras para acompañar la carta…"></textarea></label>' +
          '<p class="pista"><span id="ent-contador">0</span>/' + MAX_MENSAJE + ' · Este mensaje <strong>no va cifrado</strong>: no escribas aquí la llave.</p>' +
          '<label class="rep-label" for="ent-programar">Programar entrega (opcional)' +
          '<input id="ent-programar" type="datetime-local"></label>' +
          '<p class="pista">Si eliges una fecha futura, la carta solo aparecerá en «Recibidas» de esa persona cuando llegue el momento.</p>' +
          '<p class="fallo" id="ent-error" role="alert" hidden></p>' +
          '<button type="button" class="btn" id="ent-enviar" disabled>Enviar carta</button>' +
          '</div>' +
          '<div id="ent-hecho" hidden></div>' +
          '</div>';
        document.body.appendChild(panel);
        var previoOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        var $ = function (id) { return document.getElementById(id); };
        var caja = panel.querySelector(".panel-reporte-caja");
        $("ent-sobre").textContent = nombreSobre || "esa persona";
        // Mínimo del datetime-local: ahora + 5 min (hora local del dispositivo).
        var prog = document.getElementById("ent-programar");
        if (prog) {
          var minD = new Date(Date.now() + 5 * 60 * 1000);
          var pad = function (n) { return n < 10 ? "0" + n : String(n); };
          prog.min = minD.getFullYear() + "-" + pad(minD.getMonth() + 1) + "-" + pad(minD.getDate()) +
            "T" + pad(minD.getHours()) + ":" + pad(minD.getMinutes());
        }
        var $buscar = $("ent-buscar");
        var $lista = $("ent-resultados");
        var $contactosCaja = $("ent-contactos-caja");
        var $contactos = $("ent-contactos");
        var $msgBusqueda = $("ent-busqueda-msg");
        var $mensaje = $("ent-mensaje");
        var $error = $("ent-error");
        var $enviar = $("ent-enviar");

        function cerrar() {
          clearTimeout(timer);
          busquedaN++; // descarta respuestas de búsquedas en vuelo
          document.removeEventListener("keydown", teclas, true);
          document.body.style.overflow = previoOverflow;
          if (panel.parentNode) panel.parentNode.removeChild(panel);
          if (abridor && abridor.focus && document.body.contains(abridor)) { try { abridor.focus(); } catch (x) {} }
        }
        panel._cerrar = cerrar;

        function enfocables() {
          var lista = caja.querySelectorAll("button, input, textarea, a[href]");
          var out = [];
          for (var i = 0; i < lista.length; i++) {
            var el = lista[i];
            if (!el.disabled && el.offsetParent !== null) out.push(el);
          }
          return out;
        }
        // Escape cierra; Tab no se escapa del diálogo.
        function teclas(ev) {
          if (ev.key === "Escape") { ev.preventDefault(); if (!enviando) cerrar(); return; }
          if (ev.key !== "Tab") return;
          var f = enfocables();
          if (!f.length) return;
          var primero = f[0], ultimo = f[f.length - 1];
          if (!caja.contains(document.activeElement)) { ev.preventDefault(); primero.focus(); }
          else if (ev.shiftKey && document.activeElement === primero) { ev.preventDefault(); ultimo.focus(); }
          else if (!ev.shiftKey && document.activeElement === ultimo) { ev.preventDefault(); primero.focus(); }
        }
        document.addEventListener("keydown", teclas, true);

        $("ent-cerrar").addEventListener("click", function () { if (!enviando) cerrar(); });
        panel.addEventListener("click", function (ev) { if (ev.target === panel && !enviando) cerrar(); });

        function mostrarError(texto) {
          $error.textContent = texto || "";
          $error.hidden = !texto;
        }

        function pintarResultados(lista) {
          $lista.innerHTML = "";
          if (!lista.length) { $msgBusqueda.textContent = "No hay usuarios con ese nombre."; return; }
          $msgBusqueda.textContent = lista.length === 1 ? "1 usuario encontrado." : lista.length + " usuarios encontrados.";
          lista.forEach(function (u) {
            var li = document.createElement("li");
            var b = document.createElement("button");
            b.type = "button";
            b.className = "btn sec";
            b.textContent = u.usuario; // textContent: nunca HTML
            b.addEventListener("click", function () { elegir(u.usuario); });
            li.appendChild(b);
            $lista.appendChild(li);
          });
        }

        // Contactos frecuentes (Fase 4): se traen una vez al abrir el modal (hasta 20, ya
        // ordenados por frecuencia/recencia) y se filtran aquí mismo según se escribe, sin
        // esperar al debounce ni al mínimo de letras de la búsqueda global de abajo.
        var contactos = [];
        function pintarContactos(q) {
          if (!contactos.length) { $contactosCaja.hidden = true; return; }
          var qn = q.trim().toLowerCase();
          var filtrados = qn
            ? contactos.filter(function (c) { return c.usuario.toLowerCase().indexOf(qn) !== -1; })
            : contactos;
          filtrados = filtrados.slice(0, 8);
          if (!filtrados.length) { $contactosCaja.hidden = true; return; }
          $contactosCaja.hidden = false;
          $contactos.innerHTML = "";
          filtrados.forEach(function (c) {
            var li = document.createElement("li");
            var b = document.createElement("button");
            b.type = "button";
            b.className = "btn sec";
            b.textContent = c.usuario; // textContent: nunca HTML
            b.addEventListener("click", function () { elegir(c.usuario); });
            li.appendChild(b);
            $contactos.appendChild(li);
          });
        }
        api("/api/contactos").then(function (lista) {
          contactos = Array.isArray(lista) ? lista : [];
          if (!seleccionado) pintarContactos($buscar.value || "");
        }).catch(function () {}); // best-effort: sin contactos no se rompe el envío normal

        function buscar() {
          var q = $buscar.value.trim();
          clearTimeout(timer);
          var n = ++busquedaN;
          $lista.innerHTML = "";
          if (Array.from(q).length < MIN_BUSQUEDA) {
            $msgBusqueda.textContent = q ? "Escribe al menos " + MIN_BUSQUEDA + " letras." : "";
            return;
          }
          $msgBusqueda.textContent = "Buscando…";
          timer = setTimeout(function () {
            api("/api/usuarios/buscar?q=" + encodeURIComponent(q)).then(function (lista) {
              if (n !== busquedaN) return; // llegó tarde: ya se escribió otra cosa
              pintarResultados(Array.isArray(lista) ? lista : []);
            }).catch(function (e) {
              if (n !== busquedaN) return;
              $msgBusqueda.textContent = mensajeUsuario(e);
            });
          }, ESPERA_BUSQUEDA);
        }
        $buscar.addEventListener("input", function () {
          pintarContactos($buscar.value);
          buscar();
        });

        function elegir(usuario) {
          seleccionado = usuario;
          busquedaN++;
          $("ent-paso-buscar").hidden = true;
          $("ent-elegido").hidden = false;
          $("ent-elegido-nombre").textContent = usuario;
          $enviar.disabled = false;
          mostrarError("");
          $mensaje.focus();
        }
        $("ent-cambiar").addEventListener("click", function () {
          seleccionado = null;
          $("ent-elegido").hidden = true;
          $("ent-paso-buscar").hidden = false;
          $enviar.disabled = true;
          $buscar.focus();
          pintarContactos($buscar.value);
          buscar();
        });

        $mensaje.addEventListener("input", function () {
          $("ent-contador").textContent = String(Array.from($mensaje.value).length);
        });

        $enviar.addEventListener("click", function () {
          if (!seleccionado || enviando) return;
          var mensaje = $mensaje.value.trim();
          // El mensaje viaja sin cifrar: se impide pegar por error la llave de esta carta.
          var llave = llaveDe(cartaId);
          if (mensaje && llave && mensaje.toLowerCase().indexOf(llave.toLowerCase()) !== -1) {
            mostrarError("El mensaje incluye la llave de la carta. Quítala: el mensaje no va cifrado y la llave debe ir por otro canal.");
            return;
          }
          enviando = true;
          $enviar.disabled = true;
          $enviar.textContent = "Enviando…";
          mostrarError("");
          var destino = seleccionado;

          // Fase 2: intento best-effort de cifrar la llave para el destinatario. Nunca bloquea
          // ni falla el envío: si algo no sale, se manda sin `llave_cifrada` (como Fase 1).
          function obtenerLlaveCifrada() {
            if (!llave || !window.Llaves || !window.Llaves.soportado()) return Promise.resolve(null);
            return api("/api/usuarios/" + encodeURIComponent(destino) + "/clave-publica")
              .then(function (r) {
                if (!r || !r.clave_publica) return null;
                return window.Llaves.cifrarLlavePara(llave, r.clave_publica);
              })
              .catch(function () { return null; }); // 404 sin_clave_publica, sin red, etc.
          }

          var programarEl = document.getElementById("ent-programar");
          var programadaPara = null;
          if (programarEl && programarEl.value) {
            // datetime-local es hora local; convertimos a ISO UTC para el servidor.
            var dProg = new Date(programarEl.value);
            if (!Number.isNaN(dProg.getTime()) && dProg.getTime() > Date.now() + 60000) {
              programadaPara = dProg.toISOString();
            }
          }

          obtenerLlaveCifrada().then(function (llaveCifrada) {
            return api("/api/entregar-carta", {
              method: "POST",
              body: {
                carta_id: cartaId,
                usuario: destino,
                mensaje: mensaje || null,
                llave_cifrada: llaveCifrada || null,
                programada_para: programadaPara
              }
            });
          }).then(function (r) {
            enviando = false;
            var nombre = (r && r.usuario) || destino;
            var cuando = (r && r.programada_para) ? new Date(r.programada_para) : null;
            $("ent-form").hidden = true;
            var hecho = $("ent-hecho");
            if (cuando && !Number.isNaN(cuando.getTime())) {
              var txtCuando = cuando.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
              hecho.innerHTML =
                '<p class="kicker">programada</p><h2 class="titulo-reporte">Carta programada</h2>' +
                '<p class="sub">Llegará a <strong id="ent-hecho-nombre"></strong> el <strong id="ent-hecho-cuando"></strong>.</p>' +
                '<p class="aviso aviso-llaves ent-aviso">No olvides enviarle la <strong>llave</strong> por otro canal. ' +
                'Sin ella no podrá leer la carta cuando le llegue.</p>' +
                '<button type="button" class="btn" id="ent-listo">Listo</button>';
              hecho.hidden = false;
              $("ent-hecho-nombre").textContent = nombre;
              $("ent-hecho-cuando").textContent = txtCuando;
            } else {
              hecho.innerHTML =
                '<p class="kicker">listo</p><h2 class="titulo-reporte">Carta enviada</h2>' +
                '<p class="sub">Ya aparece en «Recibidas» de <strong id="ent-hecho-nombre"></strong>.</p>' +
                '<p class="aviso aviso-llaves ent-aviso">No olvides enviarle la <strong>llave</strong> por otro canal (otro chat, SMS, en persona…). ' +
                'Sin ella no podrá leer la carta.</p>' +
                '<button type="button" class="btn" id="ent-listo">Listo</button>';
              hecho.hidden = false;
              $("ent-hecho-nombre").textContent = nombre;
            }
            $("ent-listo").addEventListener("click", cerrar);
            $("ent-listo").focus();
            if (typeof opts.onEnviado === "function") { try { opts.onEnviado(nombre); } catch (x) {} }
          }).catch(function (e) {
            enviando = false;
            $enviar.disabled = false;
            $enviar.textContent = "Enviar carta";
            mostrarError(mensajeUsuario(e));
          });
        });

        $buscar.focus();
      }

      return { abrirModal: abrirModal, cerrarModal: cerrarModal };
    }
  };
})();
