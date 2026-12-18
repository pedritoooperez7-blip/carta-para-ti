/**
 * Pruebas mínimas del modelo de paquetes cifrados (misma forma que usa el frontend).
 * Ejecutar: node --test server/test/caja-like.test.js
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const B64URL = /^[A-Za-z0-9_-]+$/;

function esPack(p) {
  return p && typeof p === "object" &&
    typeof p.s === "string" && p.s.length === 22 && B64URL.test(p.s) &&
    typeof p.i === "string" && p.i.length === 16 && B64URL.test(p.i) &&
    typeof p.c === "string" && p.c.length >= 22 && p.c.length <= 3000000 && B64URL.test(p.c);
}

function bytesABase64Url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

test("esPack acepta un paquete bien formado", () => {
  const pack = {
    s: bytesABase64Url(crypto.randomBytes(16)),
    i: bytesABase64Url(crypto.randomBytes(12)),
    c: bytesABase64Url(crypto.randomBytes(32))
  };
  assert.equal(pack.s.length, 22);
  assert.equal(pack.i.length, 16);
  assert.ok(esPack(pack));
});

test("esPack rechaza paquetes incompletos o mal formados", () => {
  assert.ok(!esPack(null));
  assert.ok(!esPack({}));
  assert.ok(!esPack({ s: "x", i: "y", c: "z" }));
  assert.ok(!esPack({
    s: bytesABase64Url(crypto.randomBytes(16)),
    i: bytesABase64Url(crypto.randomBytes(12)),
    c: "!!!"
  }));
});

test("fecha de apertura obligatoria: Date inválida se detecta", () => {
  const invalida = new Date("no-es-fecha");
  assert.ok(Number.isNaN(invalida.getTime()));
  const valida = new Date("2027-06-01T12:00:00.000Z");
  assert.ok(!Number.isNaN(valida.getTime()));
});
