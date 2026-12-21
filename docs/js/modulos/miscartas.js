/** Mis cartas: lista del autor, borrar carta, exportar/importar llaves (con frase maestra opcional).
 * Módulo de ruta con carga diferida: app.js lo pide solo al entrar en esa vista y le pasa window.CartaCore.
 */
(function () {
  window.CartaModulos = window.CartaModulos || {};
  window.CartaModulos.miscartas = {
    nombre: "miscartas",
    version: 19,
    montar: function (core) {
      "use strict";
      var $app = document.getElementById("app");
      var api = core.api;
      var MIS_LLAVES = core.MIS_LLAVES;
      var enlaceCarta = core.enlaceCarta;
      var esc = core.esc;
      var textoCuba = core.textoCuba;
      var copiarTexto = core.copiarTexto;
      var leerSobres = core.leerSobres;
      var guardarSobres = core.guardarSobres;
      var SOBRES_CACHE = core.SOBRES_CACHE;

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
          if (core.ruta() !== "/mis-cartas") return true;
          return vistaMisCartas().then(function () { return true; });
        });
      }

      function leerLlaves() {
        try { return JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}") || {}; } catch (x) { return {}; }
      }

      /** Export / import local de llaves (solo dispositivo, sin servidor). Se usa con la lista vacía o llena. */
      function engancharLlaves(mis) {
          var msgLlaves = document.getElementById("llaves-msg");
          var btnExport = document.getElementById("exportar-llaves");
          var campoFrase = document.getElementById("frase-llaves");
          function descargarBlob(objeto) {
            var blob = new Blob([JSON.stringify(objeto, null, 2)], { type: "application/json;charset=utf-8" });
            var a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = "carta-llaves-" + new Date().toISOString().slice(0, 10) + ".json";
            a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
          }
          if (btnExport) {
            btnExport.addEventListener("click", function () {
              var payload = {
                version: 1,
                exportado: new Date().toISOString(),
                origen: "carta-para-ti",
                llaves: leerLlaves()
              };
              var frase = campoFrase ? campoFrase.value : "";
              if (!frase) {
                descargarBlob(payload);
                if (msgLlaves) {
                  msgLlaves.hidden = false;
                  msgLlaves.className = "pista";
                  msgLlaves.textContent = "Archivo de llaves descargado (sin proteger). Guárdalo en un lugar seguro y no lo subas a internet.";
                }
                return;
              }
              // Protegido con frase maestra: se cifra igual que una carta (Caja: AES-GCM + PBKDF2).
              // La frase nunca se envía al servidor; solo sirve para abrir este archivo.
              btnExport.disabled = true;
              window.Caja.cifrarTexto(frase, JSON.stringify(payload)).then(function (pack) {
                descargarBlob({ version: 2, cifrado: true, origen: "carta-para-ti", pack: pack });
                if (msgLlaves) {
                  msgLlaves.hidden = false;
                  msgLlaves.className = "pista";
                  msgLlaves.textContent = "Archivo protegido descargado. Necesitarás la misma frase para importarlo; guárdala aparte.";
                }
              }).catch(function () {
                if (msgLlaves) {
                  msgLlaves.hidden = false;
                  msgLlaves.className = "fallo";
                  msgLlaves.textContent = "La frase maestra debe tener al menos 8 caracteres. Escribe una más larga o déjala en blanco.";
                }
              }).then(function () { btnExport.disabled = false; });
            });
          }
          var inputImport = document.getElementById("importar-llaves");
          if (inputImport) {
            inputImport.addEventListener("change", function (ev) {
              var file = ev.target.files && ev.target.files[0];
              if (!file) return;
              var reader = new FileReader();
              function fusionarYGuardar(data) {
                var nuevas = null;
                if (data && data.llaves && typeof data.llaves === "object") nuevas = data.llaves;
                else if (data && typeof data === "object" && !Array.isArray(data)) nuevas = data;
                if (!nuevas) throw new Error("formato");
                // Solo entradas id→llave bien formadas (evita basura o claves peligrosas como __proto__).
                var validas = {}, total = 0;
                Object.keys(nuevas).forEach(function (id) {
                  var v = nuevas[id];
                  if (id === "__proto__" || id === "constructor" || id === "prototype") return;
                  if (!/^[A-Za-z0-9_-]{4,64}$/.test(id)) return;
                  if (typeof v !== "string" || v.length < 8 || v.length > 80) return;
                  validas[id] = v; total++;
                });
                if (!total) throw new Error("formato");
                var actuales = {};
                try { actuales = JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}"); } catch (e) {}
                var merged = {};
                Object.keys(actuales).forEach(function (k) { merged[k] = actuales[k]; });
                Object.keys(validas).forEach(function (k) { merged[k] = validas[k]; });
                localStorage.setItem(MIS_LLAVES, JSON.stringify(merged));
                if (msgLlaves) {
                  msgLlaves.hidden = false;
                  msgLlaves.className = "pista";
                  msgLlaves.textContent = "Se importaron " + total + " llave(s) y se fusionaron con las de este dispositivo.";
                }
                setTimeout(function () { vistaMisCartas(); }, 1200);
              }
              reader.onload = function () {
                var texto = String(reader.result || "");
                var data;
                try {
                  data = JSON.parse(texto);
                } catch (err) {
                  if (msgLlaves) {
                    msgLlaves.hidden = false;
                    msgLlaves.className = "fallo";
                    msgLlaves.textContent = "Archivo inválido. Debe ser el JSON exportado desde esta app (o un objeto id→llave).";
                  }
                  ev.target.value = "";
                  return;
                }
                if (data && data.cifrado === true && data.pack) {
                  // Archivo protegido con frase maestra: se necesita la misma frase para abrirlo.
                  var frase = campoFrase ? campoFrase.value : "";
                  if (!frase) {
                    if (msgLlaves) {
                      msgLlaves.hidden = false;
                      msgLlaves.className = "fallo";
                      msgLlaves.textContent = "Este archivo está protegido con una frase maestra. Escríbela arriba y vuelve a elegir el archivo.";
                    }
                    ev.target.value = "";
                    return;
                  }
                  window.Caja.descifrarTexto(frase, data.pack).then(function (texto2) {
                    fusionarYGuardar(JSON.parse(texto2));
                  }).catch(function () {
                    if (msgLlaves) {
                      msgLlaves.hidden = false;
                      msgLlaves.className = "fallo";
                      msgLlaves.textContent = "Frase incorrecta o archivo dañado. Revisa la frase e inténtalo de nuevo.";
                    }
                  }).then(function () { ev.target.value = ""; });
                  return;
                }
                try {
                  fusionarYGuardar(data);
                } catch (err) {
                  if (msgLlaves) {
                    msgLlaves.hidden = false;
                    msgLlaves.className = "fallo";
                    msgLlaves.textContent = "Archivo inválido. Debe ser el JSON exportado desde esta app (o un objeto id→llave).";
                  }
                }
                ev.target.value = "";
              };
              reader.onerror = function () {
                if (msgLlaves) {
                  msgLlaves.hidden = false;
                  msgLlaves.className = "fallo";
                  msgLlaves.textContent = "No se pudo leer el archivo.";
                }
              };
              reader.readAsText(file);
            });
          }
      }

      function htmlControlesLlaves() {
        return '<div class="acciones acciones-compactas" style="margin-bottom:.5rem">' +
          '<button type="button" class="btn sec" id="exportar-llaves">Exportar llaves (archivo)</button>' +
          '<label class="btn sec" style="cursor:pointer">Importar llaves<input type="file" id="importar-llaves" accept=".json,.txt,application/json,text/plain" hidden></label>' +
          '</div>' +
          '<label class="pista" style="display:block;margin-bottom:1rem">Frase maestra para proteger el archivo (opcional, 8+ caracteres). Al importar un archivo protegido, escribe aquí la misma frase.<br>' +
          '<input type="password" id="frase-llaves" placeholder="déjalo en blanco para no proteger el archivo" autocomplete="off" style="margin-top:.25rem;max-width:22rem;width:100%"></label>' +
          '<p class="pista" id="llaves-msg" role="status" aria-live="polite" hidden></p>';
      }

      function vistaMisCartas() {
        return api("/api/mis-cartas").then(function (lista) {
          if (!lista.length) {
            $app.innerHTML =
              '<section class="pantalla"><p class="kicker">tuyas</p><h1>Mis cartas</h1>' +
              '<p class="sub">Todavía no has escrito ninguna.</p>' +
              '<div class="acciones"><a class="btn" href="#/escribir">Escribir una</a></div>' +
              '<p class="pista">¿Estrenas teléfono? Importa aquí el archivo de llaves que exportaste antes; se fusiona con lo que haya en este dispositivo.</p>' +
              htmlControlesLlaves() + '</section>';
            engancharLlaves({});
            return;
          }
          var mis = {};
          try { mis = JSON.parse(localStorage.getItem(MIS_LLAVES) || "{}"); } catch (x) {}
          $app.innerHTML =
            '<section class="pantalla"><p class="kicker">tuyas</p><h1>Mis cartas</h1>' +
            '<p class="aviso aviso-llaves">Las llaves solo se guardan en este navegador, no en el servidor. Guarda una copia segura fuera de este dispositivo antes de cambiar de teléfono o borrar sus datos.</p>' +
            htmlControlesLlaves() +
            '<div class="lista">' +
            lista.map(function (c) {
              var enlace = enlaceCarta(c.id);
              var llave = mis[c.id] || "";
              var waEnlace = "https://wa.me/?text=" + encodeURIComponent("Te escribí una carta. Ábrela aquí: " + enlace);
              var waLlave = "https://wa.me/?text=" + encodeURIComponent("La llave para abrir tu carta es: " + llave);
              var programadas = Array.isArray(c.programadas) ? c.programadas : [];
              var htmlProg = "";
              if (programadas.length) {
                htmlProg = programadas.map(function (p) {
                  var cuando = p && p.programada_para ? new Date(p.programada_para) : null;
                  var txt = cuando && !Number.isNaN(cuando.getTime())
                    ? cuando.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
                    : "fecha pendiente";
                  var quien = (p && p.usuario) ? p.usuario : "un usuario";
                  var eid = (p && p.id) ? String(p.id) : "";
                  return '<div class="bloque-programada" data-entrega="' + esc(eid) + '">' +
                    '<p class="etiqueta-programada">⏰ Programada para <strong>' + esc(quien) + '</strong> · <span class="prog-fecha">' + esc(txt) + '</span></p>' +
                    '<div class="acciones acciones-compactas acciones-programada">' +
                    '<button type="button" class="btn sec btn-reprogramar" data-id="' + esc(eid) + '">Cambiar fecha</button>' +
                    '<button type="button" class="btn sec btn-cancelar-prog" data-id="' + esc(eid) + '">Cancelar envío</button>' +
                    '</div></div>';
                }).join("");
              }
              var html =
                '<div class="item item-propia">' +
                '<div class="item-cabecera">' +
                '<span class="item-nombre">' + esc(c.destinatario) + '</span>' +
                '<small>' + textoCuba(c.abre_en) + '</small></div>' +
                (c.respuesta_a ? '<p class="etiqueta-respuesta">↩ Es una respuesta a otra carta</p>' : "") +
                htmlProg;
              if (llave) {
                html +=
                  '<p class="dato dato-llave"><span class="etiqueta">Llave</span> <code>' + esc(llave) + '</code></p>' +
                  '<div class="acciones acciones-compactas">' +
                  '<button type="button" class="btn sec btn-copiar-enlace" data-enlace="' + esc(enlace) + '">Copiar enlace</button>' +
                  '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(waEnlace) + '">WhatsApp: enlace</a>' +
                  '<button type="button" class="btn sec btn-copiar-llave" data-llave="' + esc(llave) + '">Copiar llave</button>' +
                  '<a class="btn sec" target="_blank" rel="noopener" href="' + esc(waLlave) + '">WhatsApp: llave</a>' +
                  '<a class="btn sec" href="#/carta/' + esc(c.id) + '">Abrir carta</a>' +
                  '<button type="button" class="btn sec btn-enviar-usuario" data-id="' + esc(c.id) + '" data-nombre="' + esc(c.destinatario || "") + '">Enviar a un usuario</button>' +
                  '<button type="button" class="btn sec btn-borrar-carta" data-id="' + esc(c.id) + '" data-nombre="' + esc(c.destinatario || "") + '">Borrar</button>' +
                  '</div>';
              } else {
                html +=
                  '<p class="fallo aviso-sin-llave">No hay una llave guardada en este navegador. Sin ella no podrás abrir la vista previa; búscala donde la guardaste.</p>' +
                  '<div class="acciones acciones-compactas">' +
                  '<a class="btn sec" href="#/carta/' + esc(c.id) + '">Abrir carta</a>' +
                  '<button type="button" class="btn sec btn-enviar-usuario" data-id="' + esc(c.id) + '" data-nombre="' + esc(c.destinatario || "") + '">Enviar a un usuario</button>' +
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
          var botonesEnviar = $app.querySelectorAll(".btn-enviar-usuario");
          for (var q = 0; q < botonesEnviar.length; q++) {
            botonesEnviar[q].addEventListener("click", function (ev) {
              var btn = ev.currentTarget;
              btn.disabled = true;
              core.cargarModulo("entregar").then(function (m) {
                btn.disabled = false;
                m.abrirModal({
                  cartaId: btn.getAttribute("data-id"),
                  nombreSobre: btn.getAttribute("data-nombre"),
                  abridor: btn,
                  onEnviado: function (usuario) {
                    aviso.hidden = false;
                    aviso.className = "pista";
                    aviso.textContent = "Enviada a " + usuario + ". Recuerda mandarle la llave por otro canal.";
                  }
                });
              }).catch(function (e) {
                btn.disabled = false;
                aviso.hidden = false;
                aviso.className = "fallo";
                aviso.textContent = core.mensajeUsuario(e);
              });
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
          // Fase 5: cancelar / reprogramar entregas aún futuras
          var botonesCancelar = $app.querySelectorAll(".btn-cancelar-prog");
          for (var cix = 0; cix < botonesCancelar.length; cix++) {
            botonesCancelar[cix].addEventListener("click", function (ev) {
              var btn = ev.currentTarget;
              var eid = btn.getAttribute("data-id");
              if (!eid) return;
              if (!confirm("¿Cancelar este envío programado?\n\nEl destinatario no recibirá la carta.")) return;
              btn.disabled = true;
              api("/api/mis-entregas/" + encodeURIComponent(eid), { method: "DELETE" }).then(function () {
                var bloque = btn.closest(".bloque-programada");
                if (bloque && bloque.parentNode) bloque.parentNode.removeChild(bloque);
                aviso.hidden = false;
                aviso.className = "pista";
                aviso.textContent = "Envío programado cancelado.";
              }).catch(function (e) {
                btn.disabled = false;
                aviso.hidden = false;
                aviso.className = "fallo";
                aviso.textContent = core.mensajeUsuario(e);
              });
            });
          }

          var botonesReprog = $app.querySelectorAll(".btn-reprogramar");
          for (var rix = 0; rix < botonesReprog.length; rix++) {
            botonesReprog[rix].addEventListener("click", function (ev) {
              var btn = ev.currentTarget;
              var eid = btn.getAttribute("data-id");
              if (!eid) return;
              var bloque = btn.closest(".bloque-programada");
              var actualTxt = bloque ? (bloque.querySelector(".prog-fecha") || {}).textContent : "";
              var raw = window.prompt(
                "Nueva fecha y hora de entrega (formato local, ej. 2026-12-25 18:30). Debe ser futura.",
                actualTxt || ""
              );
              if (raw == null) return; // canceló el prompt
              raw = String(raw).trim();
              if (!raw) return;
              // Aceptamos ISO o "YYYY-MM-DD HH:MM" / datetime-local-like
              var d = new Date(raw.replace(" ", "T"));
              if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now() + 60000) {
                aviso.hidden = false;
                aviso.className = "fallo";
                aviso.textContent = "La fecha no es válida o no es futura.";
                return;
              }
              btn.disabled = true;
              api("/api/mis-entregas/" + encodeURIComponent(eid), {
                method: "PATCH",
                body: { programada_para: d.toISOString() }
              }).then(function (r) {
                btn.disabled = false;
                var cuando = r && r.programada_para ? new Date(r.programada_para) : d;
                var txt = cuando.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
                if (bloque) {
                  var span = bloque.querySelector(".prog-fecha");
                  if (span) span.textContent = txt;
                }
                aviso.hidden = false;
                aviso.className = "pista";
                aviso.textContent = "Nueva fecha: " + txt;
              }).catch(function (e) {
                btn.disabled = false;
                aviso.hidden = false;
                aviso.className = "fallo";
                aviso.textContent = core.mensajeUsuario(e);
              });
            });
          }

          engancharLlaves(mis);
        });
      }

      return { vistaMisCartas: vistaMisCartas };
    }
  };
})();
