// La carta va cifrada dentro del # de la URL. La llave no viaja en el enlace.
// Si hay fecha de apertura, va aparte (3.) para poder mostrar la cuenta atrás antes de la llave.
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

  function aBase64Url(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function deBase64Url(str) {
    if (typeof str !== "string" || !/^[A-Za-z0-9_-]+$/.test(str) || str.length > 500) {
      throw new Error("formato");
    }
    var b = str.replace(/-/g, "+").replace(/_/g, "/");
    while (b.length % 4) b += "=";
    var bin = atob(b);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function partir(hash) {
    if (typeof hash !== "string") throw new Error("formato");
    if (hash.slice(0, 2) === "2.") {
      if (hash.length > 12000) throw new Error("formato");
      return { meta: null, blob: hash.slice(2) };
    }
    if (hash.slice(0, 2) === "3.") {
      if (hash.length > 13000) throw new Error("formato");
      var resto = hash.slice(2);
      var punto = resto.indexOf(".");
      if (punto < 1) throw new Error("formato");
      var meta = JSON.parse(deBase64Url(resto.slice(0, punto)));
      if (!meta || typeof meta !== "object" || Array.isArray(meta)) throw new Error("formato");
      if (meta.a != null && (typeof meta.a !== "string" || isNaN(Date.parse(meta.a)))) throw new Error("fecha");
      if (meta.d != null && (typeof meta.d !== "string" || meta.d.length > MAX_NOMBRE)) throw new Error("formato");
      return { meta: meta, blob: resto.slice(punto + 1) };
    }
    throw new Error("formato");
  }

  async function codificar(carta, llave) {
    if (!window.Caja) throw new Error("caja");
    var json = JSON.stringify(carta);
    var pack = await Caja.cifrarTexto(llave, json);
    var blob = Caja.empaquetar(pack);
    if (carta.a) {
      var meta = aBase64Url(JSON.stringify({ a: carta.a, d: carta.d }));
      return "3." + meta + "." + blob;
    }
    return "2." + blob;
  }

  async function decodificar(hash, llave) {
    if (!window.Caja) throw new Error("caja");
    var partes = partir(hash);
    var c = JSON.parse(await Caja.descifrarTexto(llave, Caja.desempaquetar(partes.blob)));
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
    partir: partir,
    enlaceDe: enlaceDe,
    extraerCodigo: extraerCodigo,
    misCartas: misCartas,
    guardarMiCarta: guardarMiCarta,
    quitarMiCarta: quitarMiCarta
  };
})();
