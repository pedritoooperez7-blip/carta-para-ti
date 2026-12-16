(function () {
  var fin = window.APERTURA_EN;

  function mostrarCarta(datos) {
    window.CARTA_ABIERTA = datos;
    document.documentElement.classList.add("con-nombre");
    if (document.querySelector("script[data-carta-vista]")) return;
    var b = document.createElement("script");
    b.src = "assets/una-carta.js?v=4";
    b.dataset.cartaVista = "1";
    document.body.appendChild(b);
  }

  function mostrarCancion() {
    var c = window.CANCION;
    if (!c || typeof c.youtube !== "string" || !/^[A-Za-z0-9_-]{6,20}$/.test(c.youtube)) return;
    if (document.getElementById("cancion")) return;
    var portada = document.querySelector(".portada");
    if (!portada) return;
    var a = document.createElement("a");
    a.id = "cancion";
    a.className = "cancion";
    a.href = "https://www.youtube.com/watch?v=" + c.youtube;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = typeof c.titulo === "string" ? c.titulo.slice(0, 80) : "Escuchar la canción";
    portada.appendChild(a);
  }

  function pedirOAbrir(clave) {
    var guardada = window.llaveGuardada ? window.llaveGuardada(clave) : "";
    if (guardada && window.abrirSello) {
      window.abrirSello(clave, guardada).then(mostrarCarta).catch(function () {
        try { sessionStorage.removeItem("carta-llave-" + clave); } catch (e) {}
        if (window.pedirLlave) window.pedirLlave(clave, mostrarCarta);
      });
      return;
    }
    if (window.pedirLlave) window.pedirLlave(clave, mostrarCarta);
  }

  function alAbrir() {
    if (window.brindar) window.brindar();
    mostrarCancion();
    var clave = document.body && document.body.dataset.carta;
    if (!clave) return;
    pedirOAbrir(clave);
  }

  var nodos = {
    d: document.querySelector('[data-u="d"]'),
    h: document.querySelector('[data-u="h"]'),
    m: document.querySelector('[data-u="m"]'),
    s: document.querySelector('[data-u="s"]'),
  };

  function dos(n) {
    return String(n).padStart(2, "0");
  }

  function pintar(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var d = Math.floor(total / 86400);
    var h = Math.floor((total % 86400) / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    if (nodos.d) nodos.d.textContent = String(d);
    if (nodos.h) nodos.h.textContent = dos(h);
    if (nodos.m) nodos.m.textContent = dos(m);
    if (nodos.s) nodos.s.textContent = dos(s);
  }

  function sinHora() {
    var abre = document.querySelector(".abre");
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
      var hecho = window.Reloj && Reloj.reintentar ? Reloj.reintentar() : Promise.reject();
      hecho.then(function () { location.reload(); }).catch(function () { b.disabled = false; });
    });
    (abre && abre.parentNode ? abre.parentNode : document.body).insertBefore(b, abre ? abre.nextSibling : null);
  }

  if (!fin) {
    document.documentElement.classList.add("abierta");
    alAbrir();
    return;
  }

  if (!window.Reloj) {
    sinHora();
    return;
  }

  var id = 0;
  var abierto = false;
  function vigilar() {
    var ahora = Reloj.ahora();
    if (ahora == null) return;
    var ms = fin - ahora;
    if (ms <= 0) {
      if (id) clearInterval(id);
      if (abierto) return;
      abierto = true;
      document.documentElement.classList.add("abierta");
      alAbrir();
      return;
    }
    pintar(ms);
  }

  Reloj.cuandoListo(function (_err, ahora) {
    if (ahora == null) {
      sinHora();
      return;
    }
    vigilar();
    if (!abierto) id = setInterval(vigilar, 1000);
  });
})();
