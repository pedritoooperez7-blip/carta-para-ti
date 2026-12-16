(function () {
  var contenedor = document.querySelector(".sobres");
  if (contenedor) {
    var sobres = Array.prototype.slice.call(contenedor.querySelectorAll(".sobre"));
    for (var i = sobres.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = sobres[i];
      sobres[i] = sobres[j];
      sobres[j] = tmp;
    }
    sobres.forEach(function (el) {
      contenedor.appendChild(el);
    });
  }

  document.querySelectorAll(".sobre").forEach(function (el) {
    el.addEventListener("click", function (e) {
      e.preventDefault();
      if (!document.documentElement.classList.contains("abierta")) return;
      var destino = el.getAttribute("href");
      var clave = el.dataset.carta;
      if (!destino || !clave || !window.pedirLlave) return;
      if (!/^carta-[a-z]+\.html$/.test(destino)) return;
      window.pedirLlave(clave, function () {
        el.classList.add("abriendo");
        var espera = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 850;
        setTimeout(function () { window.location.href = destino; }, espera);
      });
    });
  });
})();
