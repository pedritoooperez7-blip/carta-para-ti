// Pinta solo la carta que ya se descifró en memoria. No lee textos del repositorio.
(function () {
  if (window.__cartaRenderizada) return;
  window.__cartaRenderizada = true;

  function fotoABytes(b64) {
    if (!/^[A-Za-z0-9_-]+$/.test(b64) || b64.length > 3000000) throw new Error("foto");
    var b = b64.replace(/-/g, "+").replace(/_/g, "/");
    while (b.length % 4) b += "=";
    var s = atob(b);
    var u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }

  var datos = window.CARTA_ABIERTA;
  var clave = document.body && document.body.dataset.carta;
  if (!datos || !clave || datos.id !== clave) return;

  var nombre = typeof datos.nombreMostrar === "string" ? datos.nombreMostrar : "";
  function sust(t) {
    return String(t || "").replace(/\{\{nombre\}\}/g, nombre);
  }

  document.title = sust(datos.titulo);
  var h1 = document.querySelector("h1");
  if (h1) h1.textContent = sust(datos.titulo);
  var fechaEl = document.querySelector(".fecha");
  if (fechaEl) fechaEl.textContent = String(datos.fecha || "");

  var cont = document.querySelector(".parrafos");
  if (cont) {
    cont.replaceChildren();
    (datos.parrafos || []).forEach(function (t) {
      if (typeof t !== "string") return;
      var p = document.createElement("p");
      p.textContent = sust(t);
      cont.appendChild(p);
    });
    if (typeof datos.final === "string") {
      var fin = document.createElement("p");
      fin.className = "final";
      fin.textContent = sust(datos.final);
      cont.appendChild(fin);
    }
  }

  var cierre = document.querySelector(".cierre");
  if (cierre) cierre.textContent = typeof datos.cierre === "string" ? datos.cierre : "";
  var firmaSmall = document.querySelector(".firma small");
  if (firmaSmall) firmaSmall.textContent = typeof datos.firma === "string" ? datos.firma : "";

  document.querySelectorAll(".fotos").forEach(function (el) { el.remove(); });
  var lista = Array.isArray(datos.fotos) ? datos.fotos : [];
  if (lista.length) {
    var galeria = document.createElement("div");
    galeria.className = lista.length === 1 ? "fotos fotos-una" : "fotos fotos-varias";
    lista.forEach(function (item) {
      if (!item || typeof item.b64 !== "string") return;
      if (item.mime !== "image/jpeg" && item.mime !== "image/png" && item.mime !== "image/webp") return;
      var bin;
      try { bin = fotoABytes(item.b64); } catch (e) { return; }
      var fig = document.createElement("figure");
      fig.className = "foto";
      var img = document.createElement("img");
      img.src = URL.createObjectURL(new Blob([bin], { type: item.mime }));
      img.alt = typeof item.alt === "string" ? item.alt : "";
      img.loading = "lazy";
      fig.appendChild(img);
      galeria.appendChild(fig);
    });
    var regla = document.querySelector(".regla");
    if (regla && galeria.childNodes.length) regla.insertAdjacentElement("afterend", galeria);
  }

  document.querySelectorAll(".pie a[href*='wa.me']").forEach(function (el) { el.remove(); });
  if (/^\d{8,15}$/.test(String(window.WHATSAPP || ""))) {
    var wa = document.createElement("a");
    var texto = typeof datos.respuesta === "string" ? datos.respuesta : "Acabo de leer tu carta.";
    wa.href = "https://wa.me/" + window.WHATSAPP + "?text=" + encodeURIComponent(texto.slice(0, 300));
    wa.target = "_blank";
    wa.rel = "noopener noreferrer";
    wa.textContent = "Responder por WhatsApp";
    var pie = document.querySelector(".pie");
    if (pie) pie.appendChild(wa);
  }

  var carta = document.querySelector(".carta");
  if (carta && matchMedia("(pointer: fine)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.addEventListener("mousemove", function (e) {
      var x = (e.clientX / innerWidth - 0.5) * 8;
      var y = (e.clientY / innerHeight - 0.5) * -8;
      carta.style.transform = "rotateX(" + y + "deg) rotateY(" + x + "deg)";
    });
  }
})();
