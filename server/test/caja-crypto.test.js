/**
 * Prueba mínima de cifrar/descifrar con el mismo esquema que Caja (AES-GCM + PBKDF2).
 * No importa el archivo del frontend (IIFE); replica el algoritmo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

const crypto = webcrypto;
const ITER = 150000;

function bytesABase64Url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}
function bytesFromB64url(str) {
  return new Uint8Array(Buffer.from(str, "base64url"));
}

async function derivar(llave, salt) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(llave),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function cifrarTexto(llave, texto) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derivar(llave, salt);
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(texto))
  );
  return {
    s: bytesABase64Url(salt),
    i: bytesABase64Url(iv),
    c: bytesABase64Url(cifrado)
  };
}

async function descifrarTexto(llave, pack) {
  const salt = bytesFromB64url(pack.s);
  const iv = bytesFromB64url(pack.i);
  const data = bytesFromB64url(pack.c);
  const key = await derivar(llave, salt);
  const plano = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
  return new TextDecoder().decode(plano);
}

test("Caja-like: cifrar y descifrar redondea el texto", async () => {
  const llave = "prueba-llave-secreta-12";
  const texto = JSON.stringify({ titulo: "Para Ana", parrafos: ["Hola", "Te quiero"] });
  const pack = await cifrarTexto(llave, texto);
  assert.equal(pack.s.length, 22);
  assert.equal(pack.i.length, 16);
  assert.ok(pack.c.length > 20);
  const plano = await descifrarTexto(llave, pack);
  assert.equal(plano, texto);
});

test("Caja-like: llave incorrecta falla", async () => {
  const pack = await cifrarTexto("llave-correcta-xx", "secreto");
  await assert.rejects(() => descifrarTexto("llave-incorrecta-yy", pack));
});
