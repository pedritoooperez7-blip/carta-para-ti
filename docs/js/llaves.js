/**
 * Apertura automática (Fase 2): par de claves RSA-OAEP por dispositivo, con WebCrypto.
 *
 * Idea: la LLAVE de una carta sigue siendo la misma frase de siempre (la que usa Caja con
 * PBKDF2 + AES-GCM). Lo único nuevo es que, si el remitente la conoce y el destinatario ya
 * subió su clave pública, el remitente puede cifrar esa frase con la clave pública del
 * destinatario (RSA-OAEP) y mandarla junto con la carta. El destinatario la descifra con su
 * clave PRIVADA y el resto del flujo (Caja.descifrarTexto, etc.) no cambia en nada.
 *
 * La clave privada se genera con `extractable: false`: WebCrypto ni siquiera permite
 * exportarla (crypto.subtle.exportKey lanzaría un error), y se guarda como objeto CryptoKey
 * directamente en IndexedDB, nunca como texto. No sale de este navegador/dispositivo en
 * ningún momento. La clave pública sí se exporta (es pública por definición) y se sube al
 * servidor para que otros puedan cifrar para ti.
 *
 * Si algo de esto falla (navegador viejo, IndexedDB bloqueada, llave de la carta desconocida,
 * destinatario sin clave pública…) todo se degrada en silencio a pedir la llave a mano, que es
 * el comportamiento de Fase 1 y sigue funcionando siempre.
 */
(function (root) {
  "use strict";
  var DB_NOMBRE = "carta-para-ti-llaves";
  var ALMACEN = "pares";
  var REGISTRO_ID = "actual";
  var ALGORITMO = { name: "RSA-OAEP", hash: "SHA-256" };
  var MODULUS_LENGTH = 2048;
  var PUBLIC_EXPONENT = new Uint8Array([0x01, 0x00, 0x01]);

  function soportado() {
    return !!(root.indexedDB && root.crypto && root.crypto.subtle && root.crypto.subtle.generateKey);
  }

  // ---------- base64url (idéntico en espíritu a docs/js/caja.js) ----------
  function bytesABase64Url(bytes) {
    var bin = "";
    var PASO = 4096;
    for (var i = 0; i < bytes.length; i += PASO) {
      var n = Math.min(PASO, bytes.length - i);
      var tmp = new Array(n);
      for (var k = 0; k < n; k++) tmp[k] = bytes[i + k];
      bin += String.fromCharCode.apply(null, tmp);
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function bytesFromB64url(str) {
    if (typeof str !== "string" || !/^[A-Za-z0-9_-]+$/.test(str) || str.length > 5000) {
      throw new Error("clave");
    }
    var b = str.replace(/-/g, "+").replace(/_/g, "/");
    while (b.length % 4) b += "=";
    var s = atob(b);
    var u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }

  // ---------- IndexedDB: un único registro con el par de claves de este dispositivo ----------
  var idbPromesa = null;
  function abrirIDB() {
    if (idbPromesa) return idbPromesa;
    idbPromesa = new Promise(function (ok, ko) {
      if (!root.indexedDB) { ko(new Error("idb")); return; }
      var rq;
      try { rq = indexedDB.open(DB_NOMBRE, 1); } catch (e) { ko(e); return; }
      rq.onupgradeneeded = function () {
        var db = rq.result;
        if (!db.objectStoreNames.contains(ALMACEN)) db.createObjectStore(ALMACEN, { keyPath: "id" });
      };
      rq.onsuccess = function () {
        var db = rq.result;
        db.onversionchange = function () { db.close(); idbPromesa = null; };
        ok(db);
      };
      rq.onerror = function () { ko(rq.error || new Error("idb")); };
      rq.onblocked = function () { ko(new Error("idb")); };
    }).catch(function (e) { idbPromesa = null; throw e; });
    return idbPromesa;
  }
  function idbTx(modo, fn) {
    return abrirIDB().then(function (db) {
      return new Promise(function (ok, ko) {
        var tx = db.transaction(ALMACEN, modo);
        var st = tx.objectStore(ALMACEN);
        var req = fn(st);
        tx.oncomplete = function () { ok(req ? req.result : undefined); };
        tx.onerror = tx.onabort = function () { ko(tx.error || new Error("idb")); };
      });
    });
  }
  function leerRegistro() {
    return idbTx("readonly", function (st) { return st.get(REGISTRO_ID); }).catch(function () { return null; });
  }
  function guardarRegistro(registro) {
    return idbTx("readwrite", function (st) { return st.put(registro); });
  }

  // ---------- generar + subir, con deduplicado de llamadas concurrentes ----------
  var asegurando = null;

  function generarPar() {
    return crypto.subtle.generateKey(
      { name: "RSA-OAEP", modulusLength: MODULUS_LENGTH, publicExponent: PUBLIC_EXPONENT, hash: "SHA-256" },
      false, // la privada no debe poder exportarse jamás; la pública siempre sale extraíble igualmente
      ["encrypt", "decrypt"]
    ).then(function (par) {
      return crypto.subtle.exportKey("spki", par.publicKey).then(function (spki) {
        var publicaB64 = bytesABase64Url(new Uint8Array(spki));
        var registro = { id: REGISTRO_ID, publicKey: par.publicKey, privateKey: par.privateKey, publicaB64: publicaB64 };
        return guardarRegistro(registro).then(function () { return registro; });
      });
    });
  }

  /**
   * Se llama tras entrar/registrarse y al arrancar la app con sesión. Si este dispositivo no
   * tiene par de claves, lo genera y sube la pública; si ya lo tiene, vuelve a subirla (barato
   * e idempotente) por si el servidor la hubiera perdido o el usuario cambió de cuenta en el
   * mismo navegador. `api` es la función CartaCore.api (o window.CartaCore.api).
   * No lanza: cualquier fallo se ignora y el usuario simplemente seguirá viendo la llave manual.
   */
  function asegurar(api) {
    if (!soportado() || typeof api !== "function") return Promise.resolve(false);
    if (asegurando) return asegurando;
    asegurando = leerRegistro()
      .then(function (registro) {
        if (registro && registro.privateKey && registro.publicaB64) return registro;
        return generarPar();
      })
      .then(function (registro) {
        return api("/api/usuarios/clave-publica", { method: "POST", body: { clave_publica: registro.publicaB64 } })
          .then(function () { return true; })
          .catch(function () { return false; }); // sin red ahora: se reintentará en el próximo asegurar()
      })
      .catch(function () { return false; })
      .then(function (r) { asegurando = null; return r; });
    return asegurando;
  }

  /** true si este dispositivo tiene ya una clave privada utilizable. */
  function tieneClavePrivada() {
    if (!soportado()) return Promise.resolve(false);
    return leerRegistro().then(function (r) { return !!(r && r.privateKey); });
  }

  /**
   * Cifra `llaveTexto` (la frase/llave de una carta, en claro) con la clave pública SPKI en
   * base64url de un destinatario. Pensado para quien ENVÍA la carta. Devuelve una cadena
   * base64url lista para mandar como `llave_cifrada`, o rechaza si algo no es válido.
   */
  function cifrarLlavePara(llaveTexto, clavePublicaB64) {
    if (!soportado()) return Promise.reject(new Error("sin_soporte"));
    var texto = String(llaveTexto || "");
    if (!texto) return Promise.reject(new Error("llave"));
    var spki;
    try { spki = bytesFromB64url(clavePublicaB64); } catch (e) { return Promise.reject(e); }
    return crypto.subtle.importKey("spki", spki.buffer, ALGORITMO, true, ["encrypt"]).then(function (clave) {
      return crypto.subtle.encrypt({ name: "RSA-OAEP" }, clave, new TextEncoder().encode(texto));
    }).then(function (cifrado) {
      return bytesABase64Url(new Uint8Array(cifrado));
    });
  }

  /**
   * Descifra una `llave_cifrada` (base64url) con la clave privada de ESTE dispositivo.
   * Pensado para quien RECIBE la carta. Nunca lanza: si no hay clave privada, si es de otro
   * dispositivo o si algo no cuadra, resuelve a "" (cadena vacía) para que el llamador recurra
   * sin más a pedir la llave a mano.
   */
  function descifrarLlave(llaveCifradaB64) {
    if (!soportado() || !llaveCifradaB64) return Promise.resolve("");
    return leerRegistro().then(function (registro) {
      if (!registro || !registro.privateKey) return "";
      var datos;
      try { datos = bytesFromB64url(llaveCifradaB64); } catch (e) { return ""; }
      return crypto.subtle.decrypt({ name: "RSA-OAEP" }, registro.privateKey, datos.buffer)
        .then(function (plano) { return new TextDecoder().decode(plano); })
        .catch(function () { return ""; });
    }).catch(function () { return ""; });
  }

  root.Llaves = {
    soportado: soportado,
    asegurar: asegurar,
    tieneClavePrivada: tieneClavePrivada,
    cifrarLlavePara: cifrarLlavePara,
    descifrarLlave: descifrarLlave
  };
})(typeof window !== "undefined" ? window : globalThis);
