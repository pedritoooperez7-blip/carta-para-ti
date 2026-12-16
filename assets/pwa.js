// Borra la caché vieja una vez y obliga a pedir el JavaScript nuevo.
(function () {
  var V = "8";
  var marca = "pt-js";

  function ya() {
    try { return sessionStorage.getItem(marca) === V; } catch (e) { return false; }
  }

  function limpiarUrl() {
    try {
      var u = new URL(location.href);
      if (!u.searchParams.has("r") && !u.searchParams.has("js")) return;
      u.searchParams.delete("r");
      u.searchParams.delete("js");
      var busca = u.searchParams.toString();
      history.replaceState(null, "", u.pathname + (busca ? "?" + busca : "") + u.hash);
    } catch (e) {}
  }

  function forzar() {
    if (ya()) {
      limpiarUrl();
      return Promise.resolve();
    }
    var p = ("caches" in window)
      ? caches.keys().then(function (keys) {
          var viejas = keys.filter(function (n) { return n !== "para-ti-v" + V; });
          return Promise.all(viejas.map(function (n) { return caches.delete(n); })).then(function () {
            return viejas.length;
          });
        })
      : Promise.resolve(0);
    return p.then(function (n) {
      try { sessionStorage.setItem(marca, V); } catch (e) {}
      if (n > 0) location.reload();
      else limpiarUrl();
    });
  }

  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("controllerchange", function () { forzar(); });
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("sw.js?v=" + V, { updateViaCache: "none" })
      .then(function (reg) { return reg.update(); })
      .catch(function () {})
      .then(forzar);
  });
})();
