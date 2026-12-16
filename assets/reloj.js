// Hora del sitio, no la del teléfono. Sale de la cabecera Date al volver a pedir esta página.
(function (root) {
  var base = null;
  var marca = 0;
  var error = null;
  var listo = false;
  var cola = [];

  function ahora() {
    if (base == null) return null;
    return base + (performance.now() - marca);
  }

  function avisar() {
    var cbs = cola.splice(0);
    for (var i = 0; i < cbs.length; i++) cbs[i](error, ahora());
  }

  function aplicar(res) {
    var h = res && res.headers ? res.headers.get("Date") : "";
    var ms = h ? Date.parse(h) : NaN;
    if (!res || !res.ok || !ms) throw new Error("reloj");
    base = ms;
    marca = performance.now();
    error = null;
    listo = true;
    avisar();
    return ahora();
  }

  function urlReloj() {
    var url = new URL("assets/favicon.svg", location.href);
    url.searchParams.set("reloj", String(Math.random()).slice(2));
    return url.toString();
  }

  function cargar() {
    var opts = { cache: "no-store", credentials: "same-origin" };
    return fetch(urlReloj(), { method: "HEAD", cache: opts.cache, credentials: opts.credentials })
      .then(function (res) {
        if (!res.ok || !res.headers.get("Date")) throw new Error("reloj");
        return res;
      })
      .catch(function () {
        return fetch(urlReloj(), { method: "GET", cache: "no-store", credentials: "same-origin" });
      })
      .then(aplicar);
  }

  function fallar(e) {
    if (base == null) error = e || new Error("reloj");
    listo = true;
    avisar();
  }

  cargar().catch(fallar);
  setInterval(function () {
    cargar().catch(function () {});
  }, 30000);

  root.Reloj = {
    ahora: ahora,
    cuandoListo: function (fn) {
      if (listo) fn(error, ahora());
      else cola.push(fn);
    },
    reintentar: function () {
      return cargar();
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
