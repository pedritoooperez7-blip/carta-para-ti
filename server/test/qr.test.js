import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const QR = require("../../docs/js/qr.js");

function finderOk(m, x0, y0) {
  // Patrón de 7x7: borde oscuro, anillo claro, centro 3x3 oscuro
  for (let dy = 0; dy < 7; dy++) for (let dx = 0; dx < 7; dx++) {
    const borde = dx === 0 || dx === 6 || dy === 0 || dy === 6;
    const centro = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
    const esperado = borde || centro ? 1 : 0;
    if (m[y0 + dy][x0 + dx] !== esperado) return false;
  }
  return true;
}

test("QR: tamaño según longitud (versiones 1 a 6)", () => {
  assert.equal(QR.matriz("a").length, 21);            // v1
  assert.equal(QR.matriz("x".repeat(20)).length, 25); // v2
  assert.equal(QR.matriz("x".repeat(30)).length, 29); // v3
  assert.equal(QR.matriz("x".repeat(60)).length, 33 + 4 * 0 + (60 > 62 ? 4 : 0)); // v4 (hasta 62 bytes)
  assert.equal(QR.matriz("x".repeat(80)).length, 37); // v5 (hasta 84 bytes)
  assert.equal(QR.matriz("x".repeat(106)).length, 41); // v6 (hasta 106 bytes)
});

test("QR: tiene los tres patrones de búsqueda y el módulo oscuro fijo", () => {
  const m = QR.matriz("llave-de-prueba-1234");
  const n = m.length;
  assert.ok(finderOk(m, 0, 0));
  assert.ok(finderOk(m, n - 7, 0));
  assert.ok(finderOk(m, 0, n - 7));
  assert.equal(m[n - 8][8], 1);
});

test("QR: patrones de sincronía alternan", () => {
  const m = QR.matriz("hola");
  for (let i = 8; i < m.length - 8; i++) {
    assert.equal(m[6][i], i % 2 === 0 ? 1 : 0);
    assert.equal(m[i][6], i % 2 === 0 ? 1 : 0);
  }
});

test("QR: es determinista y acepta UTF-8", () => {
  assert.deepEqual(QR.matriz("Ñandú-€"), QR.matriz("Ñandú-€"));
});

test("QR: rechaza textos que no caben (más de 106 bytes)", () => {
  assert.throws(() => QR.matriz("y".repeat(107)), /largo/i);
});

test("QR: svg devuelve un SVG con aria-label y sin scripts", () => {
  const s = QR.svg("abc12345");
  assert.match(s, /^<svg /);
  assert.match(s, /aria-label=/);
  assert.ok(!/<script|onload|javascript:/i.test(s));
});
