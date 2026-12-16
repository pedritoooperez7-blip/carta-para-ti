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

  if (!fin || document.documentElement.classList.contains("abierta")) {
    alAbrir();
    return;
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

  function tick() {
    var ms = fin - Date.now();
    if (ms <= 0) {
      document.documentElement.classList.add("abierta");
      alAbrir();
      clearInterval(id);
      return;
    }
    var total = Math.floor(ms / 1000);
    var d = Math.floor(total / 86400);
    var h = Math.floor((total % 86400) / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    if (nodos.d) nodos.d.textContent = String(d);
    if (nodos.h) nodos.h.textContent = dos(h);
    if (nodos.m) nodos.m.textContent = dos(m);
    if (nodos.s) nodos.s.textContent = dos(s);
  }

  tick();
  var id = setInterval(tick, 1000);
})();
