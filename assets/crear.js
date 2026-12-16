(function () {
  var $ = function (id) { return document.getElementById(id); };
  var form = $("form"), texto = $("texto"), contador = $("contador");
  var chkProg = $("prog"), fechaWrap = $("fecha-wrap"), fecha = $("fecha");
  var aviso = $("aviso"), resultado = $("resultado"), enlaceOut = $("enlace");
  var llaveOut = $("llave-salida");
  var DRAFT = "para-ti:borrador:v2";

  function fechaLocalMinima() {
    var d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }
  fecha.min = fechaLocalMinima();

  if (window.Caja && !$("llave").value) $("llave").value = Caja.generarLlave();
  $("generar-llave").addEventListener("click", function () {
    $("llave").value = Caja.generarLlave();
    guardarBorrador();
  });

  function actualizarContador() {
    var n = texto.value.length;
    contador.textContent = n + " / " + ParaTi.MAX_TEXTO;
    contador.className = n > ParaTi.MAX_TEXTO ? "ayuda aviso" : "ayuda";
  }
  texto.maxLength = ParaTi.MAX_TEXTO + 200;
  texto.addEventListener("input", actualizarContador);
  chkProg.addEventListener("change", function () {
    fechaWrap.hidden = !chkProg.checked;
  });

  function guardarBorrador() {
    try {
      localStorage.setItem(DRAFT, JSON.stringify({
        de: $("de").value, para: $("para").value, texto: texto.value
      }));
    } catch (e) {}
  }
  try {
    var b = JSON.parse(localStorage.getItem(DRAFT) || "null");
    if (b) { $("de").value = b.de || ""; $("para").value = b.para || ""; texto.value = b.texto || ""; }
  } catch (e) {}
  ["de", "para", "texto"].forEach(function (id) { $(id).addEventListener("input", guardarBorrador); });
  actualizarContador();

  function mostrarError(t) {
    aviso.textContent = t;
    aviso.className = "ayuda aviso";
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    var de = $("de").value.trim();
    var para = $("para").value.trim();
    var t = texto.value.trim();
    var llave = Caja.normalizarLlave($("llave").value);
    if (!de || !para || !t) return mostrarError("Completa tu nombre, el nombre de la persona y el texto.");
    if (de.length > ParaTi.MAX_NOMBRE || para.length > ParaTi.MAX_NOMBRE) return mostrarError("Los nombres pueden tener hasta " + ParaTi.MAX_NOMBRE + " caracteres.");
    if (t.length > ParaTi.MAX_TEXTO) return mostrarError("El texto no puede pasar de " + ParaTi.MAX_TEXTO + " caracteres.");
    if (!/^[a-z2-9-]{12,80}$/.test(llave) || llave.indexOf("--") !== -1) {
      return mostrarError("Usa Generar una llave segura, o escribe al menos 12 letras o números. El nombre de la persona no basta.");
    }
    if (llave === Caja.normalizarLlave(para) || llave === Caja.normalizarLlave(de)) {
      return mostrarError("La llave no puede ser el nombre. Quien vea el enlace no debe poder adivinarla.");
    }

    var abre = null;
    if (chkProg.checked) {
      if (!fecha.value) return mostrarError("Elige la fecha y hora de apertura.");
      var ahoraMs = window.Reloj && Reloj.ahora();
      if (ahoraMs == null && window.Reloj) {
        await new Promise(function (resolve) { Reloj.cuandoListo(function () { resolve(); }); });
        ahoraMs = Reloj.ahora();
      }
      if (ahoraMs == null) return mostrarError("No se pudo comprobar la hora. Revisa tu conexión e inténtalo otra vez.");
      abre = new Date(fecha.value).toISOString();
      if (Date.parse(abre) <= ahoraMs) return mostrarError("La fecha de apertura tiene que ser en el futuro.");
    }

    var carta = { d: de, p: para, t: t, a: abre, c: new Date().toISOString() };
    var codigo;
    try { codigo = await ParaTi.codificar(carta, llave); }
    catch (err) { return mostrarError("No se pudo cerrar la carta. Prueba otra vez."); }
    var enlace = ParaTi.enlaceDe(codigo);

    ParaTi.guardarMiCarta({ para: para, de: de, abre: abre, creada: carta.c, enlace: enlace, llave: llave });
    enlaceOut.value = enlace;
    llaveOut.value = llave;
    $("wa").href = "https://wa.me/?text=" + encodeURIComponent("Te escribí una carta. Ábrela aquí y te paso la llave aparte: " + enlace);
    resultado.hidden = false;
    aviso.textContent = "";
    pintarLista();
    resultado.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("copiar").addEventListener("click", function () { copiar(enlaceOut.value, this); });
  $("copiar-llave").addEventListener("click", function () { copiar(llaveOut.value, this); });

  function copiar(valor, boton) {
    if (!valor) return;
    var fin = function () {
      var old = boton.textContent;
      boton.textContent = "¡Copiado!";
      setTimeout(function () { boton.textContent = old; }, 1600);
    };
    function seleccionar() {
      var ta = document.createElement("textarea");
      ta.value = valor;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-999px";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); fin(); } catch (e) {}
      ta.remove();
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(valor).then(fin, seleccionar);
    else seleccionar();
  }

  function formatoFecha(iso) {
    return new Date(iso).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });
  }

  function pintarLista() {
    var ul = $("lista");
    var lista = ParaTi.misCartas();
    ul.replaceChildren();
    $("sin-cartas").hidden = lista.length > 0;
    lista.forEach(function (c) {
      if (!c || typeof c.enlace !== "string" || typeof c.para !== "string") return;
      var li = document.createElement("li");
      var titulo = document.createElement("strong");
      titulo.textContent = "Para " + c.para;
      var meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = "Creada " + formatoFecha(c.creada) + (c.abre ? " · Se abre el " + formatoFecha(c.abre) : " · Se abre al instante");
      var fila = document.createElement("div");
      fila.className = "fila";

      var copiarBtn = document.createElement("button");
      copiarBtn.className = "btn secundario";
      copiarBtn.type = "button";
      copiarBtn.textContent = "Copiar enlace";
      copiarBtn.addEventListener("click", function () { copiar(c.enlace, copiarBtn); });

      var copiarLlave = document.createElement("button");
      copiarLlave.className = "btn secundario";
      copiarLlave.type = "button";
      copiarLlave.textContent = "Copiar llave";
      copiarLlave.addEventListener("click", function () { copiar(c.llave || "", copiarLlave); });

      var ver = document.createElement("button");
      ver.className = "btn secundario";
      ver.type = "button";
      ver.textContent = "Ver";
      ver.addEventListener("click", function () {
        var destino = ParaTi.extraerCodigo(c.enlace);
        if (!destino) return;
        try { sessionStorage.setItem("para-ti:llave-lectura", c.llave || ""); } catch (e) {}
        window.location.href = ParaTi.enlaceDe(destino);
      });

      var quitar = document.createElement("button");
      quitar.className = "btn secundario";
      quitar.type = "button";
      quitar.textContent = "Quitar de este dispositivo";
      quitar.addEventListener("click", function () {
        if (confirm("Se quitará de esta lista. El enlace sigue existiendo, pero sin la llave no se puede leer.")) {
          ParaTi.quitarMiCarta(c.enlace);
          pintarLista();
        }
      });

      fila.appendChild(copiarBtn);
      fila.appendChild(copiarLlave);
      fila.appendChild(ver);
      fila.appendChild(quitar);
      li.appendChild(titulo);
      li.appendChild(meta);
      li.appendChild(fila);
      ul.appendChild(li);
    });
  }
  pintarLista();
})();
