// Cifrado de cartas. La llave no se guarda en el repositorio: sin ella el archivo no se puede leer.
(function (root) {
  var ITER = 150000;

  function bytesABase64Url(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function bytesFromB64url(str) {
    if (typeof str !== "string" || !/^[A-Za-z0-9_-]+$/.test(str) || str.length > 3000000) {
      throw new Error("paquete");
    }
    var b = str.replace(/-/g, "+").replace(/_/g, "/");
    while (b.length % 4) b += "=";
    var s = atob(b);
    var u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }

  function normalizarLlave(s) {
    return String(s || "").trim().normalize("NFC").toLowerCase().replace(/\s+/g, "-").replace(/-+/g, "-");
  }

  function generarLlave() {
    var abc = "abcdefghijkmnopqrstuvwxyz23456789";
    var bytes = crypto.getRandomValues(new Uint8Array(16));
    var out = "";
    for (var i = 0; i < bytes.length; i++) out += abc[bytes[i] % abc.length];
    return out.replace(/(.{4})(?!$)/g, "$1-");
  }

  async function derivar(llave, salt) {
    var material = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(llave),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt, iterations: ITER, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function cifrarTexto(llave, texto) {
    var clave = normalizarLlave(llave);
    if (clave.length < 8) throw new Error("llave");
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var key = await derivar(clave, salt);
    var cifrado = new Uint8Array(await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv },
      key,
      new TextEncoder().encode(texto)
    ));
    return {
      s: bytesABase64Url(salt),
      i: bytesABase64Url(iv),
      c: bytesABase64Url(cifrado)
    };
  }

  async function descifrarTexto(llave, pack) {
    if (!pack || typeof pack.s !== "string" || typeof pack.i !== "string" || typeof pack.c !== "string") {
      throw new Error("paquete");
    }
    var salt = bytesFromB64url(pack.s);
    var iv = bytesFromB64url(pack.i);
    var data = bytesFromB64url(pack.c);
    if (salt.length !== 16 || iv.length !== 12 || data.length < 16) throw new Error("paquete");
    var key = await derivar(normalizarLlave(llave), salt);
    var plano = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, data);
    return new TextDecoder().decode(plano);
  }

  function empaquetar(pack) {
    var salt = bytesFromB64url(pack.s);
    var iv = bytesFromB64url(pack.i);
    var data = bytesFromB64url(pack.c);
    if (salt.length !== 16 || iv.length !== 12) throw new Error("paquete");
    var out = new Uint8Array(salt.length + iv.length + data.length);
    out.set(salt, 0);
    out.set(iv, salt.length);
    out.set(data, salt.length + iv.length);
    return bytesABase64Url(out);
  }

  function desempaquetar(str) {
    var todo = bytesFromB64url(str);
    if (todo.length < 16 + 12 + 16 || todo.length > 800000) throw new Error("paquete");
    return {
      s: bytesABase64Url(todo.subarray(0, 16)),
      i: bytesABase64Url(todo.subarray(16, 28)),
      c: bytesABase64Url(todo.subarray(28))
    };
  }

  root.Caja = {
    normalizarLlave: normalizarLlave,
    generarLlave: generarLlave,
    cifrarTexto: cifrarTexto,
    descifrarTexto: descifrarTexto,
    empaquetar: empaquetar,
    desempaquetar: desempaquetar
  };
})(typeof window !== "undefined" ? window : globalThis);
