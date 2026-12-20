/** Página de ayuda (#/ayuda): qué es la app, la llave, cómo compartir, sin internet, modo ahorro, contraseña y preguntas frecuentes.
 * Módulo de ruta con carga diferida: app.js lo pide solo al entrar en esa vista y le pasa window.CartaCore.
 * Es pública: se puede ver sin sesión (también la enlaza la pantalla de inicio).
 */
(function () {
  window.CartaModulos = window.CartaModulos || {};
  window.CartaModulos.ayuda = {
    nombre: "ayuda",
    version: 16,
    montar: function (core) {
      "use strict";
      var $app = document.getElementById("app");
      var esc = core.esc;

      // Secciones: id (para el índice), título y párrafos cortos (2–3 líneas como máximo).
      var SECCIONES = [
        {
          id: "que-es",
          titulo: "1. ¿Qué es esta app?",
          parrafos: [
            "Aquí escribes una carta personal, con fotos si quieres, y la dejas lista para que otra persona la abra el día que tú elijas.",
            "La carta se cifra en tu teléfono antes de enviarse. Hasta ese día, quien recibe el enlace solo ve para quién es y una cuenta atrás. La hora de apertura es siempre la de Cuba."
          ]
        },
        {
          id: "llave",
          titulo: "2. La llave es lo más importante",
          parrafos: [
            "La llave es la clave secreta que abre tu carta. Sin ella, nadie puede leerla: ni la persona que la recibe, ni tú, ni el autor de la app.",
            "El servidor no tiene la llave ni puede adivinarla. Por eso nadie puede recuperarla por ti si se pierde.",
            "Guárdala bien: cópiala, anótala o exporta tus llaves desde «Mis cartas»."
          ]
        },
        {
          id: "compartir",
          titulo: "3. Cómo compartir",
          parrafos: [
            "Cuando la carta se crea, la app te da un enlace y una llave. Son dos cosas distintas y las dos hacen falta.",
            "Envía el enlace por un canal (por ejemplo, WhatsApp) y la llave por otro (por ejemplo, un mensaje de texto o en persona).",
            "Así, si alguien ve uno de los dos mensajes, no puede abrir la carta."
          ]
        },
        {
          id: "sin-internet",
          titulo: "4. Si se corta el internet",
          parrafos: [
            "Mientras escribes, la app guarda un borrador en tu teléfono cada pocos segundos. Si se va la señal o cierras la página, al volver a «Escribir» lo recuperas.",
            "Las fotos no se guardan en el borrador: tendrás que elegirlas otra vez.",
            "Si la carta ya estaba lista y falló el envío, queda guardada cifrada en tu teléfono y se vuelve a intentar sola cuando regrese la conexión. También puedes tocar «Reintentar ahora».",
            "No cierres sesión ni borres los datos del navegador mientras haya una carta pendiente."
          ]
        },
        {
          id: "ahorro",
          titulo: "5. Modo ahorro",
          parrafos: [
            "Sirve para gastar menos datos. Se activa solo si la conexión es lenta o si tu teléfono tiene el ahorro de datos puesto. También puedes activarlo tú con el botón de arriba a la izquierda.",
            "En modo ahorro hay menos animaciones, no se descarga la música hasta que la pidas (y es una versión más ligera) y las partes de la app se cargan solo cuando las necesitas.",
            "Tus cartas y su cifrado funcionan igual."
          ]
        },
        {
          id: "contrasena",
          titulo: "6. Sin recuperación de contraseña",
          parrafos: [
            "La app no usa correo ni mensajes SMS, así que no hay forma de restablecer una contraseña olvidada.",
            "Si la pierdes, no podrás entrar a tu cuenta ni ver tus cartas enviadas desde ella. Por eso conviene exportar tus llaves desde «Mis cartas» y guardar el archivo fuera de este teléfono, por ejemplo en otro dispositivo o enviado a ti mismo."
          ]
        }
      ];

      var PREGUNTAS = [
        {
          p: "¿Puedo editar una carta ya enviada?",
          r: "No. Una carta cifrada no se puede cambiar. Si te equivocaste, bórrala en «Mis cartas» y escribe una nueva con otra llave."
        },
        {
          p: "¿Qué pasa si borro mi cuenta?",
          r: "Se borran para siempre tu usuario, tus sesiones y todas tus cartas. Las personas con el enlace ya no podrán abrirlas. No se puede deshacer."
        },
        {
          p: "¿Las fotos van cifradas?",
          r: "Sí. Las fotos se reducen y se cifran en tu teléfono, igual que el texto, antes de enviarse. El servidor solo guarda datos que no puede leer."
        },
        {
          p: "¿La persona necesita una cuenta para abrir la carta?",
          r: "No. Solo necesita el enlace, la llave y esperar a la fecha de apertura."
        },
        {
          p: "Puse una llave y no abre. ¿Qué hago?",
          r: "Revisa que no falten letras, espacios de más ni cambios entre mayúsculas y minúsculas. Si copiaste la llave, pégala de nuevo. Puedes intentar todas las veces que quieras."
        }
      ];

      function irA(id) {
        var el = document.getElementById("ayuda-" + id);
        if (!el) return;
        var calmado = document.body.classList.contains("modo-ahorro");
        try { el.scrollIntoView({ behavior: calmado ? "auto" : "smooth", block: "start" }); }
        catch (e) { el.scrollIntoView(); }
        // Pone el foco en el título para lectores de pantalla (sin cambiar la dirección #/ayuda).
        el.setAttribute("tabindex", "-1");
        try { el.focus({ preventScroll: true }); } catch (e2) {}
      }

      function vistaAyuda() {
        var indice = SECCIONES.map(function (s) {
          return '<li><button type="button" class="ayuda-ir" data-ir="' + esc(s.id) + '">' + esc(s.titulo.replace(/^\d+\.\s*/, "")) + "</button></li>";
        }).join("") + '<li><button type="button" class="ayuda-ir" data-ir="preguntas">Preguntas frecuentes</button></li>';

        var secciones = SECCIONES.map(function (s) {
          return '<section class="ayuda-seccion" aria-labelledby="ayuda-' + esc(s.id) + '">' +
            '<h2 id="ayuda-' + esc(s.id) + '">' + esc(s.titulo) + "</h2>" +
            s.parrafos.map(function (t) { return '<p class="sub">' + esc(t) + "</p>"; }).join("") +
            "</section>";
        }).join("");

        var preguntas = '<section class="ayuda-seccion" aria-labelledby="ayuda-preguntas">' +
          '<h2 id="ayuda-preguntas">7. Preguntas frecuentes</h2>' +
          PREGUNTAS.map(function (q) {
            return '<details class="ayuda-pregunta"><summary>' + esc(q.p) + '</summary><p class="sub">' + esc(q.r) + "</p></details>";
          }).join("") +
          "</section>";

        $app.innerHTML =
          '<section class="pantalla pantalla-ayuda">' +
          '<p class="kicker">ayuda</p><h1>Cómo funciona</h1>' +
          '<p class="sub">Lo básico para escribir, guardar y compartir tus cartas sin perderte.</p>' +
          '<nav class="ayuda-indice" aria-label="Secciones de la ayuda"><ul>' + indice + "</ul></nav>" +
          secciones + preguntas +
          '<div class="acciones ayuda-acciones">' +
          '<button type="button" class="btn" id="ayuda-volver">Volver al inicio</button>' +
          '<button type="button" class="btn sec btn-ajustes-contacto" id="ayuda-reportar"><span class="icono-ajustes" aria-hidden="true">!</span><span>Reportar un problema</span></button>' +
          "</div>" +
          '<p class="pista">¿Quieres empezar ya? <a href="#/escribir">Escribir una carta</a></p>' +
          "</section>";

        var botones = $app.querySelectorAll(".ayuda-ir");
        for (var i = 0; i < botones.length; i++) {
          botones[i].addEventListener("click", function (ev) { irA(ev.currentTarget.getAttribute("data-ir")); });
        }
        document.getElementById("ayuda-volver").addEventListener("click", function () {
          // Siempre a un sitio conocido: la dirección #/ayuda se puede abrir directamente y no hay «pantalla anterior» fiable.
          location.hash = "#/";
        });
        document.getElementById("ayuda-reportar").addEventListener("click", core.abrirReporte);
      }

      return { vistaAyuda: vistaAyuda };
    }
  };
})();
