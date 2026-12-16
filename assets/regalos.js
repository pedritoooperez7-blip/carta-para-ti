// WhatsApp y música libre de derechos (archivo local)
window.WHATSAPP = "5352677163";

// Reproductor de música con archivo local (sin YouTube)
(function () {
  var audio = null;
  var btn = null;
  var sonando = false;

  function actualizarBoton() {
    if (!btn) return;
    if (sonando) {
      btn.textContent = "⏸ Silenciar";
      btn.classList.add("sonando");
      btn.setAttribute("aria-label", "Silenciar la música");
    } else {
      btn.textContent = "▶ Música";
      btn.classList.remove("sonando");
      btn.setAttribute("aria-label", "Reproducir la música");
    }
  }

  function toggle() {
    if (!audio) {
      audio = new Audio("assets/musica.mp3");
      audio.loop = true;
      audio.volume = 0.55;
      audio.addEventListener("play", function () {
        sonando = true;
        actualizarBoton();
      });
      audio.addEventListener("pause", function () {
        sonando = false;
        actualizarBoton();
      });
      audio.addEventListener("error", function () {
        console.warn("No se pudo cargar assets/musica.mp3");
        if (btn) {
          btn.textContent = "▶ Música (falta archivo)";
          btn.disabled = true;
        }
      });
    }

    if (sonando) {
      audio.pause();
    } else {
      var p = audio.play();
      if (p && typeof p.catch === "function") {
        p.catch(function () {
          // El navegador puede bloquear autoplay; el clic del usuario debería bastar
          sonando = false;
          actualizarBoton();
        });
      }
    }
  }

  function crearBoton() {
    if (document.querySelector(".musica-btn")) return;
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = "musica-btn";
    btn.textContent = "▶ Música";
    btn.title = "Música de fondo";
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      toggle();
    });
    document.body.appendChild(btn);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", crearBoton);
  } else {
    crearBoton();
  }
})();
