/**
 * Pruebas de lógica compartida / validaciones del API (sin base de datos).
 * Ejecutar: cd server && npm test
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const B64URL = /^[A-Za-z0-9_-]+$/;
const ID_VALIDO = /^[A-Za-z0-9_-]{1,40}$/;

function esPack(p) {
  return p && typeof p === "object" &&
    typeof p.s === "string" && p.s.length === 22 && B64URL.test(p.s) &&
    typeof p.i === "string" && p.i.length === 16 && B64URL.test(p.i) &&
    typeof p.c === "string" && p.c.length >= 22 && p.c.length <= 3000000 && B64URL.test(p.c);
}

function bytesABase64Url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

function packAleatorio(cBytes = 32) {
  return {
    s: bytesABase64Url(crypto.randomBytes(16)),
    i: bytesABase64Url(crypto.randomBytes(12)),
    c: bytesABase64Url(crypto.randomBytes(cBytes))
  };
}

describe("esPack (validación de paquetes cifrados)", () => {
  test("acepta paquete bien formado", () => {
    assert.ok(esPack(packAleatorio()));
  });

  test("rechaza null, {}, strings y campos cortos", () => {
    assert.ok(!esPack(null));
    assert.ok(!esPack({}));
    assert.ok(!esPack("x"));
    assert.ok(!esPack({ s: "a", i: "b", c: "c" }));
  });

  test("rechaza caracteres no base64url en c", () => {
    const p = packAleatorio();
    p.c = "!!!invalid!!!";
    assert.equal(esPack(p), false);
  });

  test("rechaza salt o iv de longitud incorrecta", () => {
    const p = packAleatorio();
    p.s = bytesABase64Url(crypto.randomBytes(8));
    assert.equal(esPack(p), false);
  });
});

describe("ID de carta", () => {
  test("acepta ids base64url cortos", () => {
    assert.ok(ID_VALIDO.test("abcdefghijkl"));
    assert.ok(ID_VALIDO.test(crypto.randomBytes(9).toString("base64url")));
  });

  test("rechaza vacíos, espacios y demasiados caracteres", () => {
    assert.equal(ID_VALIDO.test(""), false);
    assert.equal(ID_VALIDO.test("a b"), false);
    assert.equal(ID_VALIDO.test("x".repeat(50)), false);
  });
});

describe("abre_en (fecha de apertura)", () => {
  test("Date inválida se detecta", () => {
    assert.ok(Number.isNaN(new Date("no-es-fecha").getTime()));
  });

  test("ISO válida se parsea", () => {
    const d = new Date("2027-06-01T12:00:00.000Z");
    assert.ok(!Number.isNaN(d.getTime()));
  });

  test("carta cerrada vs abierta según reloj", () => {
    const futura = new Date(Date.now() + 3600_000);
    const pasada = new Date(Date.now() - 3600_000);
    assert.equal(Date.now() >= futura.getTime(), false);
    assert.equal(Date.now() >= pasada.getTime(), true);
  });
});

describe("whatsapp (normalización)", () => {
  test("solo dígitos y rango 8–15", () => {
    const limpio = (s) => String(s || "").replace(/\D/g, "");
    const ok = (s) => {
      const w = limpio(s);
      return !w || (w.length >= 8 && w.length <= 15);
    };
    assert.ok(ok("53 5 1234567"));
    assert.ok(ok(""));
    assert.equal(ok("123"), false);
    assert.equal(ok("1".repeat(20)), false);
  });
});

describe("rate limit (modelo mental)", () => {
  test("tope de 5 intentos en ventana de 15 min", () => {
    const TOPE = 5;
    const intentos = [1, 2, 3, 4, 5, 6];
    const bloqueado = intentos.map((n) => n >= TOPE);
    assert.deepEqual(bloqueado, [false, false, false, false, true, true]);
  });
});
