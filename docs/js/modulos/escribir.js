/** Escribir carta: formulario, fotos, cifrado, pantalla post-creación y QR de la llave.
 * Módulo de ruta con carga diferida: app.js lo pide solo al entrar en esa vista y le pasa window.CartaCore.
 */
(function () {
  window.CartaModulos = window.CartaModulos || {};
  window.CartaModulos.escribir = {
    nombre: "escribir",
    version: 13,
    montar: function (core) {
      "use strict";
      var $app = document.getElementById("app");
      var USUARIO = core.USUARIO;
      var esc = core.esc;
      var limpiarBorrador = core.limpiarBorrador;
      var leerBorrador = core.leerBorrador;
      var programarGuardadoBorrador = core.programarGuardadoBorrador;
      var guardarBorradorCampos = core.guardarBorradorCampos;
      var cubaAISO = core.cubaAISO;
      var api = core.api;
      var MIS_LLAVES = core.MIS_LLAVES;
      var enlaceCarta = core.enlaceCarta;
      var copiarTexto = core.copiarTexto;
      var mensajeUsuario = core.mensajeUsuario;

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

      /** Carga qr.min.js solo cuando se pide el QR (≈3 KB; no pesa en el arranque). */
      var promesaQR = null;
      function cargarQR() {
        if (window.QRLlave) return Promise.resolve();
        if (!promesaQR) promesaQR = new Promise(function (ok, ko) {
          var sc = document.createElement("script");
          sc.src = "js/qr.min.js?v=13";
          sc.onload = ok;
          sc.onerror = function () { promesaQR = null; ko(new Error("qr")); };
          document.head.appendChild(sc);
        });
        return promesaQR;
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
          '<p class="fallo" id="err" role="alert" aria-live="assertive" hidden></p><button type="submit">Crear carta</button></form>' +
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
        core.setLimpiar(function () { genPreview++; });
        // Recuperar borrador offline (sessionStorage; sin fotos binarias; nunca se sube sin cifrar).
        try {
          var borr = leerBorrador();
          if (borr) {
            if (borr.destinatario) form.destinatario.value = borr.destinatario;
            if (borr.texto) form.texto.value = borr.texto;
            if (borr.whatsapp) form.whatsapp.value = borr.whatsapp;
            if (borr.llave) form.llave.value = borr.llave;
            if (borr.abrir) form.abrir.value = borr.abrir;
            var errB = document.getElementById("err");
            if (errB) {
              errB.textContent = borr.pendienteEnvio
                ? "Se recuperó un borrador que no se pudo enviar por la red. Revisa y pulsa «Crear carta»."
                : "Se recuperó un borrador guardado en este dispositivo. Puedes seguir editando.";
              errB.hidden = false;
            }
          }
        } catch (e) {}
        form.addEventListener("input", function () { programarGuardadoBorrador(form); });
        form.addEventListener("change", function () { programarGuardadoBorrador(form); });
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
                  // Limpiar borrador si existía
                  limpiarBorrador();
                  f.style.display = "none";
                  document.getElementById("listo").innerHTML =
                    '<div class="aviso aviso-compacto aviso-post-creacion">' +
                    '<h2>¡Carta creada!</h2>' +
                    '<p class="sub aviso-critico"><strong>Importante:</strong> sin la llave nadie (ni tú) puede leer el contenido. El servidor no la tiene. Guárdala ya.</p>' +
                    '<p class="sub">' + (llaveGuardada
                      ? "La llave también quedó guardada en este navegador (solo aquí)."
                      : "No se pudo guardar la llave en este navegador. Cópiala ahora; no se puede recuperar.") + "</p>" +
                    '<ol class="checklist-llave">' +
                    '<li>Copia el enlace y envíalo a la persona.</li>' +
                    '<li>Envía la llave por <strong>otro canal</strong> (otro chat, SMS, en persona…).</li>' +
                    '<li>Guarda tú también una copia de la llave (archivo o anotación segura).</li>' +
                    '</ol>' +
                    '<p class="dato"><span class="etiqueta">Enlace</span><br><a href="' + esc(enlace) + '">' + esc(enlace) + "</a></p>" +
                    '<p class="dato"><span class="etiqueta">Llave</span><br><code id="llave-creada">' + esc(llave) + "</code></p>" +
                    '<div class="acciones acciones-compactas">' +
                    '<button type="button" class="btn btn-copiar-enlace">Copiar enlace</button>' +
                    '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(waEnlace) + '">WhatsApp: enlace</a>' +
                    '<button type="button" class="btn sec btn-copiar-llave">Copiar llave</button>' +
                    '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(waLlave) + '">WhatsApp: llave</a>' +
                    '<button type="button" class="btn sec" id="descargar-llave">Descargar archivo con la llave</button>' +
                    '<button type="button" class="btn sec" id="qr-llave-btn">Mostrar QR de la llave</button>' +
                    '<a class="btn sec" href="#/escribir">Otra carta</a>' +
                    '</div>' +
                    '<div id="qr-llave" class="qr-llave" hidden></div>' +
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
                  var btnQR = document.getElementById("qr-llave-btn");
                  if (btnQR) btnQR.addEventListener("click", function () {
                    var caja = document.getElementById("qr-llave");
                    if (!caja.hidden) { caja.hidden = true; btnQR.textContent = "Mostrar QR de la llave"; return; }
                    btnQR.disabled = true;
                    cargarQR().then(function () {
                      caja.innerHTML = window.QRLlave.svg(llave) +
                        '<p class="pista">Escanéalo con la cámara de otro teléfono para pasar la llave sin escribirla. Es solo la llave: el enlace va por otro canal.</p>';
                      caja.hidden = false; btnQR.textContent = "Ocultar QR";
                    }).catch(function () {
                      aviso.hidden = false;
                      aviso.textContent = "No se pudo mostrar el QR. Usa «Copiar llave» o el archivo.";
                    }).then(function () { btnQR.disabled = false; });
                  });
                  var btnDesc = document.getElementById("descargar-llave");
                  if (btnDesc) {
                    btnDesc.addEventListener("click", function () {
                      var texto =
                        "Carta Para ti\n" +
                        "Enlace: " + enlace + "\n" +
                        "Llave: " + llave + "\n" +
                        "Fecha de apertura (Cuba): " + (abrir || "") + "\n\n" +
                        "Sin la llave no se puede leer la carta. El servidor no la guarda.\n";
                      var blob = new Blob([texto], { type: "text/plain;charset=utf-8" });
                      var a = document.createElement("a");
                      a.href = URL.createObjectURL(blob);
                      a.download = "llave-carta-" + (res.id || "para-ti").slice(0, 12) + ".txt";
                      a.click();
                      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
                      aviso.hidden = false;
                      aviso.textContent = "Archivo descargado. Guárdalo en un lugar seguro.";
                    });
                  }
                });
          }).catch(function (x) {
            var detalle = "";
            var esRed = x && x.message === "Failed to fetch";
            if (x && x.status === 401) detalle = "Tu sesión caducó. Vuelve a entrar.";
            else if (esRed) detalle = navigator.onLine === false
              ? "Estás sin conexión. La carta no se envió; vuelve a intentarlo cuando regrese internet."
              : "No se pudo conectar. Revisa tu conexión e inténtalo de nuevo; la carta no se envió.";
            else if (x && x.message === "foto_invalida") detalle = "No se pudo leer una de las fotos. Elige JPG o PNG desde la galería.";
            else if (x && x.message === "foto_grande") detalle = "Una foto es demasiado pesada. Prueba con otra o sube menos.";
            else if (x && (x.name === "RangeError" || /too many arguments|Maximum call stack/i.test(String(x.message || "")))) detalle = "El teléfono no pudo preparar las fotos. Prueba con una sola.";
            else if (x) detalle = mensajeUsuario(x);
            else detalle = "No se pudo guardar la carta. Revisa tu conexión.";
            // Guardar borrador de texto (sin fotos) si falló por red, para no perder el trabajo.
            if (esRed) {
              guardarBorradorCampos(f, { pendienteEnvio: true });
              detalle += " Se guardó un borrador en este dispositivo; al volver a «Escribir» o recuperar la red podrás reintentar.";
            } else {
              // Conservar texto ante otros errores de red intermitente / validación tras cifrado
              guardarBorradorCampos(f, null);
            }
            err.textContent = detalle;
            err.hidden = false;
            boton.disabled = false; boton.textContent = esRed ? "Reintentar" : "Crear carta";
            progreso.hidden = true;
          });
        });
      }

      return { vistaEscribir: vistaEscribir };
    }
  };
})();
