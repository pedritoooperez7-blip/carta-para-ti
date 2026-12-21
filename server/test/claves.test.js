/**
 * Fase 2: clave pública por usuario (apertura automática). Prueba src/claves.js con el mismo
 * pool en memoria que entregas.test.js: nunca se valida contenido criptográfico real (eso es
 * cosa del navegador/WebCrypto), solo forma, acceso y rate-limit.
 *
 * Ejecutar: cd server && npm test
 */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { _setPool, pool } from "../src/db.js";
import { crearPoolFalso } from "./helpers/fake-pool.js";

_setPool(crearPoolFalso());
const C = await import("../src/claves.js");

function crearRes() {
  return {
    codigo: 200, cuerpo: undefined, cabeceras: {},
    status(c) { this.codigo = c; return this; },
    json(b) { this.cuerpo = b; return this; },
    set(k, v) { this.cabeceras[k] = v; return this; }
  };
}
async function llamar(handler, { usuario, body = {}, params = {} }) {
  const res = crearRes();
  await handler({ usuario, body, params }, res);
  return res;
}
async function crearUsuario(nombre) {
  const { rows } = await pool.query(
    "insert into usuarios (usuario, clave_hash) values ($1, $2) returning id, usuario",
    [nombre, "hash"]
  );
  return { id: rows[0].id, usuario: rows[0].usuario };
}
// SPKI real-ista en forma (base64url, longitud típica de una clave RSA-OAEP 2048 bits ~ 300-400).
const CLAVE_VALIDA = "A".repeat(C.MIN_CLAVE_PUBLICA + 50);

let ana, beto;
beforeEach(async () => {
  _setPool(crearPoolFalso()); // base limpia en cada prueba
  ana = await crearUsuario("Ana");
  beto = await crearUsuario("Beto");
});

describe("POST /api/usuarios/clave-publica", () => {
  test("guarda una clave pública válida", async () => {
    const res = await llamar(C.guardarClavePublica, { usuario: ana, body: { clave_publica: CLAVE_VALIDA } });
    assert.equal(res.codigo, 200);
    assert.deepEqual(res.cuerpo, { ok: true });
  });

  test("rechaza una clave demasiado corta", async () => {
    const res = await llamar(C.guardarClavePublica, { usuario: ana, body: { clave_publica: "corta" } });
    assert.equal(res.codigo, 400);
    assert.equal(res.cuerpo.error, "clave_publica");
  });

  test("rechaza caracteres fuera de base64url", async () => {
    const res = await llamar(C.guardarClavePublica, { usuario: ana, body: { clave_publica: CLAVE_VALIDA + "+/=" } });
    assert.equal(res.codigo, 400);
    assert.equal(res.cuerpo.error, "clave_publica");
  });

  test("rechaza una clave demasiado larga", async () => {
    const res = await llamar(C.guardarClavePublica, {
      usuario: ana,
      body: { clave_publica: "A".repeat(C.MAX_CLAVE_PUBLICA + 1) }
    });
    assert.equal(res.codigo, 400);
    assert.equal(res.cuerpo.error, "clave_publica");
  });

  test("reemplaza una clave anterior del mismo usuario (un solo dispositivo activo)", async () => {
    await llamar(C.guardarClavePublica, { usuario: ana, body: { clave_publica: CLAVE_VALIDA } });
    const otra = "B".repeat(C.MIN_CLAVE_PUBLICA + 50);
    await llamar(C.guardarClavePublica, { usuario: ana, body: { clave_publica: otra } });
    const res = await llamar(C.obtenerClavePublica, { usuario: beto, params: { usuario: "Ana" } });
    assert.equal(res.cuerpo.clave_publica, otra);
  });
});

describe("GET /api/usuarios/:usuario/clave-publica", () => {
  test("devuelve la clave pública si existe", async () => {
    await llamar(C.guardarClavePublica, { usuario: beto, body: { clave_publica: CLAVE_VALIDA } });
    const res = await llamar(C.obtenerClavePublica, { usuario: ana, params: { usuario: "Beto" } });
    assert.equal(res.codigo, 200);
    assert.equal(res.cuerpo.clave_publica, CLAVE_VALIDA);
  });

  test("404 sin_clave_publica si el usuario existe pero no ha subido ninguna", async () => {
    const res = await llamar(C.obtenerClavePublica, { usuario: ana, params: { usuario: "Beto" } });
    assert.equal(res.codigo, 404);
    assert.equal(res.cuerpo.error, "sin_clave_publica");
  });

  test("404 usuario_no_encontrado si el usuario no existe", async () => {
    const res = await llamar(C.obtenerClavePublica, { usuario: ana, params: { usuario: "Nadie" } });
    assert.equal(res.codigo, 404);
    assert.equal(res.cuerpo.error, "usuario_no_encontrado");
  });

  test("nunca filtra la clave privada: la respuesta solo trae clave_publica", async () => {
    await llamar(C.guardarClavePublica, { usuario: beto, body: { clave_publica: CLAVE_VALIDA } });
    const res = await llamar(C.obtenerClavePublica, { usuario: ana, params: { usuario: "Beto" } });
    assert.deepEqual(Object.keys(res.cuerpo), ["clave_publica"]);
  });

  test("respeta el límite de consultas por ventana", async () => {
    await llamar(C.guardarClavePublica, { usuario: beto, body: { clave_publica: CLAVE_VALIDA } });
    let ultimo;
    for (let i = 0; i < C.LIMITES.consultar.tope + 1; i++) {
      ultimo = await llamar(C.obtenerClavePublica, { usuario: ana, params: { usuario: "Beto" } });
    }
    assert.equal(ultimo.codigo, 429);
    assert.ok(ultimo.cabeceras["Retry-After"]);
  });
});
