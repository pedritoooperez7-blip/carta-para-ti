(function () {
  var app = document.getElementById("app");
  var fallos = 0;

  function limpiar() { app.replaceChildren(); }

  function mensaje(titulo, texto) {
    limpiar();
    var t = document.createElement("div");
    t.className = "tarjeta";
    t.style.textAlign = "center";
    var h = document.createElement("h1");
    h.textContent = titulo;
    h.style.fontSize = "40px";
    var p = document.createElement("p");
    p.textContent = texto;
    p.style.margin = "12px 0 20px";
    var a = document.createElement("a");
    a.className = "btn";
    a.href = "crear.html";
    a.textContent = "Escribir una carta";
    t.appendChild(h);
    t.appendChild(p);
    t.appendChild(a);
    app.appendChild(t);
  }

  function pintarCarta(c) {
    limpiar();
    document.title = "Para " + c.p;
    var art = document.createElement("article");
    art.className = "leer-carta";
    var h = document.createElement("h1");
    h.textContent = "Para " + c.p;
    var de = document.createElement("p");
    de.className = "de";
    de.textContent = "con amor de " + c.d;
    art.appendChild(h);
    art.appendChild(de);
    c.t.split(/\n+/).forEach(function (linea) {
      if (!linea.trim()) return;
      var p = document.createElement("p");
      p.textContent = linea;
      art.appendChild(p);
    });
    var firma = document.createElement("div");
    firma.className = "firma";
    firma.textContent = c.d;
    art.appendChild(firma);
    app.appendChild(art);
  }

  function contar(c, hasta) {
    limpiar();
    var box = document.createElement("section");
    box.className = "tarjeta cuenta-propia";
    var k = document.createElement("p");
    k.className = "sub";
    k.textContent = "Esta carta se abre en";
    var h = document.createElement("h1");
    h.textContent = "Tienes una carta";
    var fila = document.createElement("div");
    fila.className = "cuenta";
    fila.setAttribute("role", "timer");
    var unidades = { d: "días", h: "horas", m: "minutos", s: "segundos" };
    var valores = {};
    ["d", "h", "m", "s"].forEach(function (u) {
      var cel = document.createElement("div");
      var b = document.createElement("b");
      valores[u] = b;
      var s = document.createElement("span");
      s.textContent = unidades[u];
      cel.appendChild(b);
      cel.appendChild(s);
      fila.appendChild(cel);
    });
    var fecha = document.createElement("p");
    fecha.className = "ayuda";
    fecha.textContent = "Se abre el " + new Date(hasta).toLocaleString("es", { dateStyle: "long", timeStyle: "short" });
    box.appendChild(k);
    box.appendChild(h);
    box.appendChild(fila);
    box.appendChild(fecha);
    app.appendChild(box);

    function tick() {
      var ms = Date.parse(hasta) - Date.now();
      if (ms <= 0) { clearInterval(id); pintarCarta(c); return; }
      var seg = Math.floor(ms / 1000);
      var d = Math.floor(seg / 86400);
      var h2 = Math.floor((seg % 86400) / 3600);
      var m = Math.floor((seg % 3600) / 60);
      var sg = seg % 60;
      valores.d.textContent = d;
      valores.h.textContent = String(h2).padStart(2, "0");
      valores.m.textContent = String(m).padStart(2, "0");
      valores.s.textContent = String(sg).padStart(2, "0");
    }
    tick();
    var id = setInterval(tick, 1000);
  }

  function pedirLlave(codigo, previa) {
    limpiar();
    var box = document.createElement("form");
    box.className = "tarjeta";
    box.setAttribute("autocomplete", "off");
    var h = document.createElement("h1");
    h.textContent = "Esta carta tiene llave";
    h.style.fontSize = "40px";
    var p = document.createElement("p");
    p.className = "ayuda";
    p.textContent = "El enlace solo no alcanza. Escribe la llave que te enviaron aparte.";
    var input = document.createElement("input");
    input.className = "enlace";
    input.maxLength = 80;
    input.required = true;
    input.setAttribute("autocomplete", "off");
    input.setAttribute("autocapitalize", "none");
    input.setAttribute("spellcheck", "false");
    input.setAttribute("aria-label", "Llave");
    if (previa) input.value = previa;
    var fallo = document.createElement("p");
    fallo.className = "ayuda aviso";
    fallo.hidden = true;
    fallo.textContent = "Esa llave no abre esta carta.";
    var boton = document.createElement("button");
    boton.className = "btn";
    boton.type = "submit";
    boton.textContent = "Abrir";
    box.appendChild(h);
    box.appendChild(p);
    box.appendChild(input);
    box.appendChild(fallo);
    box.appendChild(boton);
    app.appendChild(box);
    input.focus();

    var ocupado = false;
    box.addEventListener("submit", function (e) {
      e.preventDefault();
      if (ocupado) return;
      var llave = Caja.normalizarLlave(input.value);
      if (llave.length < 8) { fallo.hidden = false; return; }
      ocupado = true;
      boton.disabled = true;
      fallo.hidden = true;
      var pausa = Math.min(fallos, 6) * 500;
      setTimeout(function () {
        ParaTi.decodificar(codigo, llave).then(function (c) {
          fallos = 0;
          if (c.a && Date.parse(c.a) > Date.now()) contar(c, c.a);
          else pintarCarta(c);
        }).catch(function () {
          fallos += 1;
          ocupado = false;
          boton.disabled = false;
          fallo.hidden = false;
          input.select();
        });
      }, pausa);
    });
  }

  var codigo = (location.hash || "").replace(/^#/, "");
  if (!codigo) {
    mensaje("Esta carta no tiene contenido", "El enlace parece incompleto. Pide a quien te la envió que lo vuelva a copiar.");
    return;
  }
  if (codigo.slice(0, 2) !== "2.") {
    mensaje("Este enlace ya no se puede abrir", "Las cartas antiguas iban escritas dentro del propio enlace. Pide una carta nueva.");
    return;
  }
  var pendiente = "";
  try {
    pendiente = sessionStorage.getItem("para-ti:llave-lectura") || "";
    sessionStorage.removeItem("para-ti:llave-lectura");
  } catch (e) {}
  if (pendiente) {
    ParaTi.decodificar(codigo, pendiente).then(function (c) {
      if (c.a && Date.parse(c.a) > Date.now()) contar(c, c.a);
      else pintarCarta(c);
    }).catch(function () { pedirLlave(codigo, ""); });
    return;
  }
  pedirLlave(codigo, "");
})();
