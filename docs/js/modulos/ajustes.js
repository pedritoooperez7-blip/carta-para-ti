/** Ajustes de cuenta y panel de administración (la página de ayuda vive en ayuda.js).
 * Módulo de ruta con carga diferida: app.js lo pide solo al entrar en esa vista y le pasa window.CartaCore.
 */
(function () {
  window.CartaModulos = window.CartaModulos || {};
  window.CartaModulos.ajustes = {
    nombre: "ajustes",
    version: 18,
    montar: function (core) {
      "use strict";
      var $app = document.getElementById("app");
      var USUARIO = core.USUARIO;
      var esc = core.esc;
      var abrirReporte = core.abrirReporte;
      var abrirIdea = core.abrirIdea;
      var limpiarCachePrivadaSW = core.limpiarCachePrivadaSW;
      var TOKEN = core.TOKEN;
      var SOBRES_CACHE = core.SOBRES_CACHE;
      var api = core.api;
      var MIS_LLAVES = core.MIS_LLAVES;
      var mensajeUsuario = core.mensajeUsuario;
      var textoCuba = core.textoCuba;

      // Marca el tema activo en el selector (sin volver a dibujar toda la pantalla).
      function pintarTema(avisar) {
        if (!core.tema) return;
        var actual = core.tema.actual();
        var botones = $app.querySelectorAll(".opcion-tema");
        for (var i = 0; i < botones.length; i++) {
          botones[i].setAttribute("aria-pressed", botones[i].getAttribute("data-tema") === actual ? "true" : "false");
        }
        var msg = document.getElementById("tema-msg");
        if (!msg) return;
        if (avisar) msg.textContent = actual === "claro" ? "Tema claro activado." : "Tema oscuro activado.";
        else msg.textContent = core.tema.guardado() ? "" : "Ahora se usa el tema de tu teléfono. Elige uno para dejarlo fijo.";
      }

      // Marca la tipografía activa.
      function pintarLetra(avisar) {
        if (!core.letra) return;
        var actual = core.letra.actual();
        var botones = $app.querySelectorAll(".opcion-letra");
        for (var i = 0; i < botones.length; i++) {
          botones[i].setAttribute("aria-pressed", botones[i].getAttribute("data-letra") === actual ? "true" : "false");
        }
        var muestras = $app.querySelectorAll(".ejemplo-letra");
        for (var j = 0; j < muestras.length; j++) {
          muestras[j].setAttribute("aria-pressed", muestras[j].getAttribute("data-letra") === actual ? "true" : "false");
        }
        var msg = document.getElementById("letra-msg");
        if (!msg) return;
        if (avisar) {
          var nombres = {
            actual: "Tipografía actual (elegante)",
            normal: "Tipografía normal",
            clasica: "Tipografía clásica",
            manuscrita: "Tipografía manuscrita",
            "serif-suave": "Tipografía serif suave"
          };
          msg.textContent = (nombres[actual] || "Tipografía") + " activada.";
        } else {
          msg.textContent = "";
        }
      }

      var FRASE_EJEMPLO = "Hoy quería decirte algo sencillo: gracias por estar, incluso en los días quietos.";
      function htmlEjemplo(valor, nombre) {
        return '<button type="button" class="ejemplo-letra muestra-' + valor + '" data-letra="' + valor + '" aria-pressed="false">' +
          '<span class="ej-nombre">' + esc(nombre) + '</span>' +
          '<span class="ej-titulo">Para ti</span>' +
          '<span class="ej-cuerpo">' + esc(FRASE_EJEMPLO) + '</span>' +
          '<span class="ej-boton">Abrir carta</span>' +
          '</button>';
      }

      function vistaAjustes() {
        var u = localStorage.getItem(USUARIO) || "";
        $app.innerHTML =
          '<section class="pantalla pantalla-ajustes">' +
          '<p class="kicker">cuenta</p><h1>Ajustes</h1>' +
          '<p class="sub">Sesión de ' + esc(u) + '</p>' +

          // --- Apariencia ---
          '<div class="bloque-ajuste">' +
          '<h2 class="titulo-reporte">Apariencia</h2>' +
          '<p class="sub">Tema y tipografía se guardan en este dispositivo.</p>' +

          '<p class="etiqueta-ajuste">Tema</p>' +
          '<div class="selector-tema" role="group" aria-label="Tema de la app">' +
          '<button type="button" class="opcion-tema" data-tema="oscuro" aria-pressed="false">Tema oscuro</button>' +
          '<button type="button" class="opcion-tema" data-tema="claro" aria-pressed="false">Tema claro</button>' +
          '</div>' +
          '<p class="pista" id="tema-msg" role="status" aria-live="polite"></p>' +

          '<p class="etiqueta-ajuste">Tipografía</p>' +
          '<div class="selector-letra" role="group" aria-label="Tipografía de la app">' +
          '<button type="button" class="opcion-letra" data-letra="actual" aria-pressed="false">Actual</button>' +
          '<button type="button" class="opcion-letra" data-letra="normal" aria-pressed="false">Normal</button>' +
          '<button type="button" class="opcion-letra" data-letra="clasica" aria-pressed="false">Clásica</button>' +
          '<button type="button" class="opcion-letra" data-letra="manuscrita" aria-pressed="false">Manuscrita</button>' +
          '<button type="button" class="opcion-letra" data-letra="serif-suave" aria-pressed="false">Serif suave</button>' +
          '</div>' +
          '<p class="pista" id="letra-msg" role="status" aria-live="polite"></p>' +
          '<button type="button" class="btn sec btn-ejemplos" id="ver-ejemplos" aria-expanded="false" aria-controls="ejemplos-letra">Ver ejemplos</button>' +
          '<div id="ejemplos-letra" class="selector-ejemplos" hidden>' +
          '<p class="pista">La misma frase en cada letra. Toca una para usarla en toda la app.</p>' +
          htmlEjemplo("actual", "Actual") +
          htmlEjemplo("normal", "Normal") +
          htmlEjemplo("clasica", "Clásica") +
          htmlEjemplo("manuscrita", "Manuscrita") +
          htmlEjemplo("serif-suave", "Serif suave") +
          '</div>' +
          '<p class="pista">El modo ahorro reduce animaciones y datos. Se controla con el botón de la esquina superior izquierda.</p>' +
          '</div>' +

          // --- Llaves y seguridad ---
          '<div class="bloque-ajuste">' +
          '<h2 class="titulo-reporte">Llaves y seguridad</h2>' +
          '<p class="sub"><strong>No hay recuperación de contraseña.</strong> Si olvidas la contraseña de la cuenta, no podrás entrar de nuevo. Exporta tus llaves desde «Mis cartas» y guárdalas fuera de este dispositivo.</p>' +
          '<p class="pista">Las llaves de las cartas nunca están en el servidor: sin ellas el contenido cifrado no se puede leer.</p>' +
          '<div class="acciones acciones-compactas">' +
          '<a class="btn sec" href="#/mis-cartas">Ir a Mis cartas (exportar llaves)</a>' +
          '</div>' +
          '</div>' +

          // --- Datos y cuenta ---
          '<div class="bloque-ajuste">' +
          '<h2 class="titulo-reporte">Datos y cuenta</h2>' +
          '<p class="sub">El servidor guarda paquetes cifrados, metadatos y sesiones. Puedes borrar cada carta en «Mis cartas». Si borras la cuenta, se eliminan de forma permanente tu usuario, sesiones y todas tus cartas cifradas. Esta acción no se puede deshacer.</p>' +
          '<div class="acciones acciones-compactas">' +
          '<button type="button" class="btn sec btn-borrar-cuenta" id="borrar-cuenta">Borrar mi cuenta</button>' +
          '</div>' +
          '<p class="pista" id="cuenta-msg" role="alert" aria-live="assertive" hidden></p>' +
          '</div>' +

          // --- Ayuda y contacto ---
          '<div class="bloque-ajuste">' +
          '<h2 class="titulo-reporte">Ayuda y contacto</h2>' +
          '<p class="sub">Cuéntanos si algo no funciona o comparte una idea. El mensaje se abre en WhatsApp hacia el autor; no envía el contenido de ninguna carta al servidor.</p>' +
          '<div class="acciones acciones-ajustes">' +
          '<a class="btn" href="#/ayuda">Cómo funciona (ayuda)</a>' +
          '<a class="btn sec" href="#/panel">Panel</a>' +
          '<button class="btn sec btn-ajustes-contacto" id="ajustes-reporte" type="button"><span class="icono-ajustes" aria-hidden="true">!</span><span>Reportar un problema</span></button>' +
          '<button class="btn sec btn-ajustes-contacto" id="ajustes-idea" type="button"><span class="icono-ajustes" aria-hidden="true">✦</span><span>Enviar una idea</span></button>' +
          '</div>' +
          '</div>' +

          // --- Sesión ---
          '<div class="bloque-ajuste bloque-ajuste-final">' +
          '<div class="acciones">' +
          '<button class="sec" id="salir" type="button">Cerrar sesión</button>' +
          '</div>' +
          '</div>' +

          '</section>';

        pintarTema(false);
        pintarLetra(false);

        var opcionesTema = $app.querySelectorAll(".opcion-tema");
        for (var i = 0; i < opcionesTema.length; i++) {
          opcionesTema[i].addEventListener("click", function (ev) {
            if (core.tema) core.tema.elegir(ev.currentTarget.getAttribute("data-tema"));
            pintarTema(true);
          });
        }

        var opcionesLetra = $app.querySelectorAll(".opcion-letra, .ejemplo-letra");
        for (var j = 0; j < opcionesLetra.length; j++) {
          opcionesLetra[j].addEventListener("click", function (ev) {
            if (core.letra) core.letra.elegir(ev.currentTarget.getAttribute("data-letra"));
            pintarLetra(true);
          });
        }

        var btnEjemplos = document.getElementById("ver-ejemplos");
        var panelEjemplos = document.getElementById("ejemplos-letra");
        if (btnEjemplos && panelEjemplos) {
          btnEjemplos.addEventListener("click", function () {
            var abrir = panelEjemplos.hidden;
            panelEjemplos.hidden = !abrir;
            btnEjemplos.setAttribute("aria-expanded", abrir ? "true" : "false");
            btnEjemplos.textContent = abrir ? "Ocultar ejemplos" : "Ver ejemplos";
          });
        }

        document.getElementById("ajustes-reporte").addEventListener("click", abrirReporte);
        document.getElementById("ajustes-idea").addEventListener("click", abrirIdea);
        document.getElementById("salir").addEventListener("click", function () {
          var pendientes = core.colaPendientes ? core.colaPendientes() : 0;
          if (pendientes && !confirm(
            (pendientes === 1 ? "Tienes 1 carta sin enviar." : "Tienes " + pendientes + " cartas sin enviar.") +
            " Seguirá guardada (cifrada) en este dispositivo y se enviará cuando vuelvas a entrar con esta misma cuenta y haya conexión.\n\n¿Cerrar sesión de todos modos?"
          )) return;
          core.limpiarBorrador();
          limpiarCachePrivadaSW();
          localStorage.removeItem(TOKEN);
          localStorage.removeItem(USUARIO);
          try { localStorage.removeItem(SOBRES_CACHE); } catch (e) {}
          core.setSoyAdmin(false);
          location.hash = "#/";
        });

        var btnBorrar = document.getElementById("borrar-cuenta");
        var msgCuenta = document.getElementById("cuenta-msg");
        if (btnBorrar) {
          btnBorrar.addEventListener("click", function () {
            var nombre = u || "tu usuario";
            var ok = confirm(
              "¿Borrar la cuenta «" + nombre + "» de forma permanente?\n\n" +
              "Se eliminarán todas tus cartas cifradas y no podrás recuperarlas. " +
              "Las llaves solo existen en tus dispositivos (exporta antes si las necesitas).\n\n" +
              "Esta acción no se puede deshacer."
            );
            if (!ok) return;
            var conf = prompt("Escribe tu nombre de usuario («" + nombre + "») para confirmar el borrado:");
            if (conf == null) return;
            if (String(conf).trim() !== String(nombre).trim()) {
              if (msgCuenta) {
                msgCuenta.hidden = false;
                msgCuenta.className = "fallo";
                msgCuenta.textContent = "El nombre no coincide. La cuenta no se borró.";
              }
              return;
            }
            btnBorrar.disabled = true;
            api("/api/cuenta", { method: "DELETE" }).then(function () {
              limpiarCachePrivadaSW();
              localStorage.removeItem(TOKEN);
              localStorage.removeItem(USUARIO);
              try { localStorage.removeItem(SOBRES_CACHE); } catch (e) {}
              try { localStorage.removeItem(MIS_LLAVES); } catch (e) {}
              core.setSoyAdmin(false);
              location.hash = "#/";
            }).catch(function (err) {
              btnBorrar.disabled = false;
              if (msgCuenta) {
                msgCuenta.hidden = false;
                msgCuenta.className = "fallo";
                msgCuenta.textContent = mensajeUsuario(err);
              }
            });
          });
        }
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
            '<p class="sub">Espacio: ' + esc(mbTxt) + " MB de " + esc(espacio.limiteVolumenMB || 500) + " MB (" + esc(espacio.porcentajeVolumen) + '%).</p>' +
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

      return { vistaAjustes: vistaAjustes, vistaPanel: vistaPanel };
    }
  };
})();
