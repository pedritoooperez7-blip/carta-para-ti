// La carta va cifrada dentro del # de la URL. La llave no viaja en el enlace.
(function () {
  var MAX_TEXTO = 1500;
  var MAX_NOMBRE = 60;
  var STORAGE_MIS = "para-ti:mis-cartas:v2";

  function enlaceDe(codigo) {
    var base = new URL("leer.html", location.href);
    base.hash = codigo;
    return base.toString();
  }

  function extraerCodigo(url) {
    try {
      var u = new URL(url, location.href);
      if (u.origin !== location.origin) return "";
      if (!/\/leer\.html$/.test(u.pathname)) return "";
      return u.hash.slice(1);
    } catch (e) { return ""; }
  }

  async function codificar(carta, llave) {
    if (!window.Caja) throw new Error("caja");
    var json = JSON.stringify(carta);
    var pack = await Caja.cifrarTexto(llave, json);
    return "2." + Caja.empaquetar(pack);
  }

  async function decodificar(hash, llave) {
    if (!window.Caja) throw new Error("caja");
    if (typeof hash !== "string" || hash.slice(0, 2) !== "2." || hash.length > 12000) {
      throw new Error("formato");
    }
    var pack = Caja.desempaquetar(hash.slice(2));
    var c = JSON.parse(await Caja.descifrarTexto(llave, pack));
    if (!c || typeof c.d !== "string" || typeof c.p !== "string" || typeof c.t !== "string") {
      throw new Error("carta");
    }
    if (c.d.length > MAX_NOMBRE || c.p.length > MAX_NOMBRE || c.t.length > MAX_TEXTO) {
      throw new Error("carta");
    }
    if (c.a && isNaN(Date.parse(c.a))) throw new Error("fecha");
    return c;
  }

  function misCartas() {
    try { return JSON.parse(localStorage.getItem(STORAGE_MIS) || "[]"); } catch (e) { return []; }
  }
  function guardarMiCarta(entrada) {
    var lista = misCartas().filter(function (x) { return x.enlace !== entrada.enlace; });
    lista.unshift(entrada);
    try { localStorage.setItem(STORAGE_MIS, JSON.stringify(lista.slice(0, 50))); } catch (e) {}
  }
  function quitarMiCarta(enlace) {
    var lista = misCartas().filter(function (x) { return x.enlace !== enlace; });
    try { localStorage.setItem(STORAGE_MIS, JSON.stringify(lista)); } catch (e) {}
  }

  window.ParaTi = {
    MAX_TEXTO: MAX_TEXTO,
    MAX_NOMBRE: MAX_NOMBRE,
    codificar: codificar,
    decodificar: decodificar,
    enlaceDe: enlaceDe,
    extraerCodigo: extraerCodigo,
    misCartas: misCartas,
    guardarMiCarta: guardarMiCarta,
    quitarMiCarta: quitarMiCarta
  };
})();
