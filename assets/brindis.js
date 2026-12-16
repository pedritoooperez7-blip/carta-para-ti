(function () {
  window.brindar = function () {
    try {
      if (sessionStorage.getItem("brindis") === "1") return;
      sessionStorage.setItem("brindis", "1");
    } catch (e) {}
    if (document.querySelector(".brindis")) return;

    var texto = document.createElement("p");
    texto.className = "brindis-texto";
    texto.setAttribute("aria-hidden", "true");
    texto.textContent = "Feliz 2027";
    document.body.appendChild(texto);

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTimeout(function () { texto.remove(); }, 2600);
      return;
    }

    var c = document.createElement("canvas");
    c.className = "brindis";
    c.setAttribute("aria-hidden", "true");
    document.body.appendChild(c);
    var ctx = c.getContext("2d");
    var w = 0;
    var h = 0;
    var dpr = 1;
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      c.width = Math.floor(w * dpr);
      c.height = Math.floor(h * dpr);
      c.style.width = w + "px";
      c.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    var partes = [];
    var colores = ["#e7b4bf", "#c6a15b", "#f7f0e6", "#b5444f", "#fff4e4"];
    function burst(x, y) {
      for (var i = 0; i < 26; i++) {
        var ang = Math.random() * Math.PI * 2;
        var vel = 1.1 + Math.random() * 3.2;
        partes.push({
          x: x,
          y: y,
          vx: Math.cos(ang) * vel,
          vy: Math.sin(ang) * vel - 0.5,
          g: 0.032 + Math.random() * 0.02,
          vida: 48 + Math.random() * 28,
          edad: 0,
          r: 1.2 + Math.random() * 2.1,
          color: colores[i % colores.length],
        });
      }
    }

    var t0 = performance.now();
    var proximo = 0;
    function frame(now) {
      var elapsed = now - t0;
      ctx.clearRect(0, 0, w, h);
      if (elapsed < 2600 && elapsed >= proximo) {
        burst(w * (0.18 + Math.random() * 0.64), h * (0.16 + Math.random() * 0.32));
        proximo = elapsed + 260 + Math.random() * 240;
      }
      for (var i = 0; i < partes.length; i++) {
        var p = partes[i];
        p.edad += 1;
        p.vy += p.g;
        p.x += p.vx;
        p.y += p.vy;
        ctx.globalAlpha = Math.max(0, 1 - p.edad / p.vida);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (elapsed < 5000) requestAnimationFrame(frame);
      else {
        c.remove();
        texto.remove();
      }
    }
    requestAnimationFrame(frame);
  };
})();
