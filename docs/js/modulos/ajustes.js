/** Ajustes de cuenta, panel de administración y ayuda.
 * Módulo de ruta con carga diferida: app.js lo pide solo al entrar en esa vista y le pasa window.CartaCore.
 */
(function () {
  window.CartaModulos = window.CartaModulos || {};
  window.CartaModulos.ajustes = {
    nombre: "ajustes",
    version: 13,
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

      function vistaAjustes() {
        var u = localStorage.getItem(USUARIO) || "";
        $app.innerHTML =
          '<section class="pantalla"><p class="kicker">cuenta</p><h1>Ajustes</h1>' +
          '<p class="sub">Sesión de ' + esc(u) + '</p>' +
          '<p class="pista">El modo ahorro reduce animaciones y limita la carga de datos. Puedes activarlo o desactivarlo con el botón de la esquina superior izquierda.</p>' +
          '<h2 class="titulo-reporte">Llaves y seguridad</h2>' +
          '<p class="sub"><strong>No hay recuperación de contraseña.</strong> Si olvidas la contraseña de la cuenta, no podrás entrar de nuevo (no hay email ni SMS fiables asociados). Exporta tus llaves de cartas desde «Mis cartas» y guárdalas fuera de este dispositivo.</p>' +
          '<p class="pista">Las llaves de las cartas nunca están en el servidor: sin ellas el contenido cifrado no se puede leer.</p>' +
          '<div class="acciones acciones-compactas">' +
          '<a class="btn sec" href="#/mis-cartas">Ir a Mis cartas (exportar llaves)</a>' +
          '</div>' +
          '<h2 class="titulo-reporte">Datos y retención</h2>' +
          '<p class="sub">El servidor guarda paquetes cifrados, metadatos (destinatario, fecha de apertura, usuario) y sesiones. Puedes borrar cada carta en «Mis cartas». Si borras la cuenta, se eliminan de forma permanente tu usuario, sesiones y todas tus cartas cifradas. Esta acción no se puede deshacer.</p>' +
          '<div class="acciones acciones-compactas">' +
          '<button type="button" class="btn sec btn-borrar-cuenta" id="borrar-cuenta">Borrar mi cuenta</button>' +
          '</div>' +
          '<p class="pista" id="cuenta-msg" role="alert" aria-live="assertive" hidden></p>' +
          '<h2 class="titulo-reporte">Ayuda y sugerencias</h2>' +
          '<p class="sub">Cuéntanos si algo no funciona o comparte una idea para mejorar la web. El mensaje se abre en WhatsApp hacia el autor del proyecto; no envía el contenido de ninguna carta al servidor.</p>' +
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
          '<p class="sub">Mantén la llave en un lugar seguro y no borres los datos del navegador del dispositivo donde creaste la carta hasta haberla compartido y comprobado. En “Mis cartas” puedes exportar las llaves a un archivo y consultar tus cartas.</p>' +
          '<h2>Cuenta y contraseña</h2>' +
          '<p class="sub"><strong>No hay recuperación de contraseña.</strong> No se usa correo ni SMS para restablecer el acceso. Si olvidas la contraseña, no podrás entrar a la cuenta. Exporta las llaves de tus cartas y guárdalas fuera del navegador. En Ajustes puedes borrar la cuenta y todas las cartas asociadas de forma permanente.</p>' +
          '<div class="acciones"><a class="btn" href="#/escribir">Escribir una carta</a><a class="btn sec" href="#/">Volver al inicio</a></div></section>';
      }

      return { vistaAjustes: vistaAjustes, vistaPanel: vistaPanel, vistaAyuda: vistaAyuda };
    }
  };
})();
