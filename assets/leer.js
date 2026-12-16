(function () {
  var app = document.getElementById("app");
  var espera = document.getElementById("espera");
  var main = document.querySelector("main");
  var fallos = 0;
  var idCuenta = 0;

  function vistaCuenta(activa) {
    if (espera) espera.hidden = !activa;
    if (main) main.hidden = activa;
  }

  function limpiar() { app.replaceChildren(); }

  function mensaje(titulo, texto) {
    if (idCuenta) clearInterval(idCuenta);
    vistaCuenta(false);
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
    if (idCuenta) clearInterval(idCuenta);
    vistaCuenta(false);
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

  function textoCuando(iso) {
    var t = Date.parse(iso);
    if (window.APERTURA_EN && Math.abs(t - window.APERTURA_EN) < 120000) {
      return "31 de diciembre de 2026, a las 12 de la noche, hora de Cuba";
    }
    var d = new Date(t);
    var fecha = new Intl.DateTimeFormat("es", { day: "numeric", month: "long", year: "numeric" }).format(d);
    var hora = new Intl.DateTimeFormat("es", { hour: "numeric", minute: "2-digit" }).format(d);
    return fecha + ", a las " + hora;
  }

  function dos(n) { return String(n).padStart(2, "0"); }

  function mostrarEspera(de, hasta) {
    if (!espera) return function () { return true; };
    espera.hidden = false;
    if (main) main.hidden = true;
    document.title = "Esta carta es para ti";
    var deEl = document.getElementById("de-amor");
    if (deEl) deEl.textContent = de ? "con amor de " + de : "con amor";
    var abre = document.getElementById("abre");
    if (abre) abre.textContent = textoCuando(hasta);
    var nodos = {
      d: espera.querySelector('[data-u="d"]'),
      h: espera.querySelector('[data-u="h"]'),
      m: espera.querySelector('[data-u="m"]'),
      s: espera.querySelector('[data-u="s"]')
    };
    var fin = Date.parse(hasta);
    return function (ahora) {
      var ms = fin - ahora;
      if (ms <= 0) return true;
      var seg = Math.floor(ms / 1000);
      if (nodos.d) nodos.d.textContent = String(Math.floor(seg / 86400));
      if (nodos.h) nodos.h.textContent = dos(Math.floor((seg % 86400) / 3600));
      if (nodos.m) nodos.m.textContent = dos(Math.floor((seg % 3600) / 60));
      if (nodos.s) nodos.s.textContent = dos(seg % 60);
      return false;
    };
  }

  function sinHora() {
    if (espera) espera.hidden = false;
    if (main) main.hidden = true;
    var deEl = document.getElementById("de-amor");
    if (deEl && !deEl.textContent) deEl.textContent = "con amor";
    var abre = document.getElementById("abre");
    if (abre) abre.textContent = "Conéctate a internet para comprobar la hora. Cambiar el reloj del teléfono no abre la carta.";
    if (document.getElementById("reintentar-reloj")) return;
    var b = document.createElement("button");
    b.id = "reintentar-reloj";
    b.type = "button";
    b.className = "reloj-btn";
    b.textContent = "Comprobar la hora";
    b.style.marginTop = "16px";
    b.addEventListener("click", function () {
      b.disabled = true;
      Reloj.reintentar().then(function () { location.reload(); }).catch(function () { b.disabled = false; });
    });
    if (abre && abre.parentNode) abre.parentNode.insertBefore(b, abre.nextSibling);
  }

  function vigilar(de, hasta, alCumplir) {
    if (idCuenta) clearInterval(idCuenta);
    var tick = mostrarEspera(de, hasta);
    function paso() {
      var ahora = Reloj.ahora();
      if (ahora == null) return;
      if (tick(ahora)) {
        clearInterval(idCuenta);
        idCuenta = 0;
        alCumplir();
      }
    }
    paso();
    idCuenta = setInterval(paso, 1000);
  }

  function horaServidor() {
    return new Promise(function (resolve) {
      if (!window.Reloj) return resolve(null);
      Reloj.cuandoListo(function () { resolve(Reloj.ahora()); });
    });
  }

  function abrirConLlave(codigo, llave) {
    return ParaTi.decodificar(codigo, llave).then(function (c) {
      return horaServidor().then(function (ahora) {
        if (ahora == null) {
          sinHora();
          return;
        }
        if (c.a && Date.parse(c.a) > ahora) {
          vigilar(c.d, c.a, function () { pintarCarta(c); });
          return;
        }
        pintarCarta(c);
      });
    });
  }

  function pedirLlave(codigo, previa) {
    if (idCuenta) clearInterval(idCuenta);
    if (idCuenta) clearInterval(idCuenta);
    vistaCuenta(false);
    limpiar();
    var box = document.createElement("form");
    box.className = "tarjeta";
    box.setAttribute("autocomplete", "off");
    var h = document.createElement("h1");
    h.textContent = "Escribe la llave";
    h.style.fontSize = "48px";
    var p = document.createElement("p");
    p.className = "ayuda";
    p.textContent = "La cuenta atrás ya terminó. La llave abre el sobre. El enlace solo no alcanza.";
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
      boton.textContent = "Abriendo…";
      fallo.hidden = true;
      var pausa = Math.min(fallos, 6) * 500;
      setTimeout(function () {
        abrirConLlave(codigo, llave).catch(function () {
          fallos += 1;
          ocupado = false;
          boton.disabled = false;
          boton.textContent = "Abrir";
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
  if (codigo.slice(0, 2) !== "2." && codigo.slice(0, 2) !== "3.") {
    mensaje("Este enlace ya no se puede abrir", "Las cartas antiguas iban escritas dentro del propio enlace. Pide una carta nueva.");
    return;
  }

  var partes;
  try { partes = ParaTi.partir(codigo); }
  catch (e) {
    mensaje("Esta carta no tiene contenido", "El enlace parece incompleto. Pide a quien te la envió que lo vuelva a copiar.");
    return;
  }

  var pendiente = "";
  try {
    pendiente = sessionStorage.getItem("para-ti:llave-lectura") || "";
    sessionStorage.removeItem("para-ti:llave-lectura");
  } catch (e) {}

  function despuesDeLaCuenta() {
    if (pendiente) {
      abrirConLlave(codigo, pendiente).catch(function () { pedirLlave(codigo, ""); });
      return;
    }
    pedirLlave(codigo, "");
  }

  horaServidor().then(function (ahora) {
    if (ahora == null) {
      sinHora();
      return;
    }
    var meta = partes.meta;
    var cuando = meta && meta.a ? Date.parse(meta.a) : NaN;
    var nombre = meta && typeof meta.d === "string" ? meta.d : "";
    if (cuando && cuando > ahora) {
      vigilar(nombre, meta.a, despuesDeLaCuenta);
      return;
    }
    despuesDeLaCuenta();
  });
})();
