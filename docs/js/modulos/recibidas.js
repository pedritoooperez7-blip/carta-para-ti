/** Cartas recibidas: bandeja de las cartas que otros usuarios te enviaron (Fase 1 + Fase 2).
 * Muestra remitente, mensaje de acompañamiento y estado. No muestra contenido: la carta se abre con
 * su enlace de siempre (#/carta/<id>).
 * Fase 2 (apertura automática): si la entrega trae `llave_cifrada`, al pulsar «Abrir carta» se
 * intenta descifrarla con la clave privada de ESTE dispositivo (window.Llaves) y, si se consigue, se
 * guarda en sessionStorage igual que si el destinatario la hubiera tecleado; app.js la recoge sola y
 * muestra la carta sin pedir nada. Si no hay `llave_cifrada`, no hay clave privada en este
 * dispositivo, o el descifrado falla por cualquier motivo, se navega igual y aparece la pantalla de
 * siempre pidiendo la llave (Fase 1, sin romperse nunca).
 * Módulo de ruta con carga diferida: app.js lo pide solo al entrar en #/recibidas.
 */
(function () {
  window.CartaModulos = window.CartaModulos || {};
  window.CartaModulos.recibidas = {
    nombre: "recibidas",
    version: 2,
    montar: function (core) {
      "use strict";
      var $app = document.getElementById("app");
      var api = core.api;
      var esc = core.esc;
      var textoCuba = core.textoCuba;
      var mensajeUsuario = core.mensajeUsuario;

      function fechaCorta(iso) {
        try {
          return new Date(iso).toLocaleDateString("es", { timeZone: "America/Havana", day: "numeric", month: "long", year: "numeric" });
        } catch (e) { return ""; }
      }

      function itemHTML(e, archivadas) {
        var nueva = e.estado !== "leida" && e.estado !== "archivada";
        var abre = e.abierta ? "Ya se puede abrir." : "Se podrá abrir el " + textoCuba(e.abre_en) + ".";
        return '<div class="item item-propia item-recibida' + (nueva ? " item-nueva" : "") + '">' +
          '<div class="item-cabecera">' +
          '<span class="item-nombre">De ' + esc(e.remitente || "alguien") +
          (nueva ? ' <span class="etiqueta-nueva">Nueva</span>' : "") + '</span>' +
          '<small>Enviada el ' + esc(fechaCorta(e.fecha_envio)) + '</small></div>' +
          (e.es_respuesta_a_mia ? '<p class="etiqueta-respuesta">↩ Respuesta a una carta tuya</p>' : "") +
          '<p class="sub">Carta para ' + esc(e.destinatario || "ti") + '. ' + esc(abre) + '</p>' +
          (e.mensaje ? '<blockquote class="ent-mensaje">' + esc(e.mensaje) + '</blockquote>' : "") +
          '<p class="pista">Para leerla necesitas la llave. Si aún no te la dio, pídesela a ' + esc(e.remitente || "quien te la envió") + '.</p>' +
          '<div class="acciones acciones-compactas">' +
          '<button type="button" class="btn btn-abrir-recibida" data-id="' + esc(e.id) + '" data-carta="' + esc(e.carta_id) + '" ' +
          'data-abierta="' + (e.abierta ? "1" : "0") + '" data-leida="' + (e.fecha_lectura ? "1" : "0") + '" ' +
          'data-llave="' + esc(e.llave_cifrada || "") + '">Abrir carta</button>' +
          (e.remitente
            ? '<button type="button" class="btn sec btn-responder-recibida" data-carta="' + esc(e.carta_id) + '" data-remitente="' + esc(e.remitente) + '">Responder</button>'
            : "") +
          '<button type="button" class="btn sec btn-archivar-recibida" data-id="' + esc(e.id) + '" ' +
          'data-destino="' + (archivadas ? (e.fecha_lectura ? "leida" : "entregada") : "archivada") + '">' +
          (archivadas ? "Restaurar" : "Archivar") + '</button>' +
          '</div></div>';
      }

      function pintar(lista, tab) {
        var archivadas = tab === "archivadas";
        var vacio = archivadas
          ? "No tienes cartas archivadas."
          : "Todavía no has recibido ninguna. Cuando otro usuario de Carta para ti te envíe una, aparecerá aquí.";
        $app.innerHTML =
          '<section class="pantalla"><p class="kicker">para ti</p><h1>Cartas recibidas</h1>' +
          '<div class="ent-pestanas">' +
          '<button type="button" class="btn sec" data-tab="activas" aria-pressed="' + (!archivadas) + '">Recibidas</button>' +
          '<button type="button" class="btn sec" data-tab="archivadas" aria-pressed="' + archivadas + '">Archivadas</button>' +
          '</div>' +
          (archivadas ? "" : '<p class="aviso aviso-llaves ent-aviso">Aquí llegan las cartas que te envían otros usuarios. Siguen cifradas: para abrirlas necesitas la llave que te dé quien te escribió.</p>') +
          (lista.length
            ? '<div class="lista">' + lista.map(function (e) { return itemHTML(e, archivadas); }).join("") + '</div>'
            : '<p class="sub">' + esc(vacio) + '</p>') +
          '<p class="pista" id="recibidas-msg" role="status" aria-live="polite" hidden></p></section>';

        var msg = document.getElementById("recibidas-msg");
        function fallo(e) {
          msg.hidden = false;
          msg.className = "fallo";
          msg.textContent = mensajeUsuario(e);
        }

        var tabs = $app.querySelectorAll(".ent-pestanas button");
        for (var t = 0; t < tabs.length; t++) {
          tabs[t].addEventListener("click", function (ev) {
            var destino = ev.currentTarget.getAttribute("data-tab");
            if (destino !== tab) cargar(destino).catch(fallo);
          });
        }

        var abrir = $app.querySelectorAll(".btn-abrir-recibida");
        for (var i = 0; i < abrir.length; i++) {
          abrir[i].addEventListener("click", function (ev) {
            var b = ev.currentTarget;
            var cartaId = b.getAttribute("data-carta");
            var llaveCifrada = b.getAttribute("data-llave");

            function irALaCarta() {
              // «Leída» = pulsó Abrir con la carta ya disponible. Se marca sin esperar: si falla, no estorba.
              if (b.getAttribute("data-abierta") === "1" && b.getAttribute("data-leida") !== "1") {
                api("/api/entregas/" + encodeURIComponent(b.getAttribute("data-id")), { method: "PATCH", body: { estado: "leida" } })
                  .catch(function () {});
              }
              location.hash = "#/carta/" + encodeURIComponent(cartaId);
            }

            // Fase 2: si hay llave cifrada para este dispositivo, se intenta abrir sin preguntar
            // nada. Si no se puede (sin soporte, otro dispositivo, fallo), se navega igual y la
            // pantalla de siempre pedirá la llave a mano (Fase 1).
            if (llaveCifrada && window.Llaves && window.Llaves.descifrarLlave) {
              window.Llaves.descifrarLlave(llaveCifrada).then(function (llave) {
                if (llave) { try { sessionStorage.setItem("llave-" + cartaId, llave); } catch (x) {} }
              }).catch(function () {}).then(irALaCarta);
            } else {
              irALaCarta();
            }
          });
        }

        var responder = $app.querySelectorAll(".btn-responder-recibida");
        for (var j = 0; j < responder.length; j++) {
          responder[j].addEventListener("click", function (ev) {
            var b = ev.currentTarget;
            // Se deja en sessionStorage (no en la URL) y lo consume escribir.js al montarse una sola vez.
            try {
              sessionStorage.setItem("respuesta-pendiente", JSON.stringify({
                cartaId: b.getAttribute("data-carta"),
                usuario: b.getAttribute("data-remitente")
              }));
            } catch (x) {}
            location.hash = "#/escribir";
          });
        }

        var arch = $app.querySelectorAll(".btn-archivar-recibida");
        for (var k = 0; k < arch.length; k++) {
          arch[k].addEventListener("click", function (ev) {
            var b = ev.currentTarget;
            b.disabled = true;
            api("/api/entregas/" + encodeURIComponent(b.getAttribute("data-id")), {
              method: "PATCH",
              body: { estado: b.getAttribute("data-destino") }
            }).then(function () {
              if (core.ruta() === "/recibidas") return cargar(tab);
            }).catch(function (e) {
              if (document.body.contains(b)) b.disabled = false;
              fallo(e);
            });
          });
        }
      }

      function cargar(tab) {
        var url = "/api/cartas-recibidas" + (tab === "archivadas" ? "?estado=archivadas" : "");
        return api(url).then(function (lista) {
          if (core.ruta() !== "/recibidas") return; // se fue a otra pantalla mientras cargaba
          pintar(Array.isArray(lista) ? lista : [], tab);
        });
      }

      function vistaRecibidas() { return cargar("activas"); }

      return { vistaRecibidas: vistaRecibidas };
    }
  };
})();
