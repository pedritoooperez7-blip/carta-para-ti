/**
 * Pruebas de integración reales: levantan la app de Express de verdad
 * (`server/src/index.js`) en un puerto local y le hacen peticiones HTTP con
 * fetch, igual que haría el frontend. La base de datos se sustituye por un
 * pool en memoria (`helpers/fake-pool.js`) para no depender de PostgreSQL ni
 * de red. Complementa a `api-logic.test.js` (validaciones puras) y a
 * `caja-crypto.test.js` (cifrado): aquí se prueba el flujo HTTP completo
 * pedido en el punto 12 del encargo: login/registro/rate limit y
 * crear carta + GET carta cerrada vs abierta, autor vs tercero.
 *
 * Ejecutar: cd server && npm test
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { _setPool } from "../src/db.js";
import { crearPoolFalso } from "./helpers/fake-pool.js";

_setPool(crearPoolFalso());
const { app } = await import("../src/index.js");

let server;
let base;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
});

function packValido() {
  const b64 = (n) => crypto.randomBytes(n).toString("base64url");
  return { s: b64(16), i: b64(12), c: b64(32) };
}

async function registrar(usuario, clave = "unaClaveSegura123") {
  const r = await fetch(`${base}/api/registro`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usuario, clave })
  });
  const cuerpo = await r.json();
  return { status: r.status, cuerpo };
}

describe("registro", () => {
  test("rechaza contraseña demasiado corta", async () => {
    const { status, cuerpo } = await registrar("usuario_corto_" + Date.now(), "123");
    assert.equal(status, 400);
    assert.equal(cuerpo.error, "corta");
  });

  test("crea una cuenta y devuelve token", async () => {
    const { status, cuerpo } = await registrar("ana_" + Date.now());
    assert.equal(status, 201);
    assert.ok(cuerpo.token);
    assert.ok(cuerpo.usuario);
  });

  test("rechaza un usuario ya existente", async () => {
    const usuario = "duplicado_" + Date.now();
    await registrar(usuario);
    const { status, cuerpo } = await registrar(usuario);
    assert.equal(status, 400);
    assert.equal(cuerpo.error, "no_disponible");
  });
});

describe("login y rate limit", () => {
  test("login correcto devuelve token; login incorrecto repetido bloquea (429)", async () => {
    const usuario = "login_" + Date.now();
    const clave = "unaClaveBuena123";
    await registrar(usuario, clave);

    const bien = await fetch(`${base}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario, clave })
    });
    assert.equal(bien.status, 200);
    const cuerpoBien = await bien.json();
    assert.ok(cuerpoBien.token);

    // 5 intentos fallidos agotan el tope (TOPE_INTENTOS = 5 en index.js).
    let ultimoStatus;
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${base}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuario, clave: "clave-mala-" + i })
      });
      ultimoStatus = r.status;
    }
    assert.equal(ultimoStatus, 429);

    // Un intento más (aunque la clave sea correcta) sigue bloqueado por el rate limit.
    const bloqueado = await fetch(`${base}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario, clave })
    });
    assert.equal(bloqueado.status, 429);
  });
});

describe("crear carta y permisos de lectura (autor vs tercero, cerrada vs abierta)", () => {
  async function crearUsuarioYToken() {
    const usuario = "autor_" + Date.now() + "_" + Math.random().toString(36).slice(2);
    const { cuerpo } = await registrar(usuario);
    return cuerpo.token;
  }

  test("crear carta exige sesión y un pack cifrado válido", async () => {
    const sinToken = await fetch(`${base}/api/cartas`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ destinatario: "x", sobre: packValido(), abre_en: new Date(Date.now() + 86400000).toISOString() })
    });
    assert.equal(sinToken.status, 401);

    const token = await crearUsuarioYToken();
    const packInvalido = await fetch(`${base}/api/cartas`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ destinatario: "x", sobre: { s: "corto" }, abre_en: new Date(Date.now() + 86400000).toISOString() })
    });
    assert.equal(packInvalido.status, 400);
    assert.equal((await packInvalido.json()).error, "sobre");
  });

  test("carta cerrada (futura): el tercero no ve el contenido, el autor sí", async () => {
    const token = await crearUsuarioYToken();
    const r = await fetch(`${base}/api/cartas`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ destinatario: "Alguien", sobre: packValido(), abre_en: new Date(Date.now() + 86400000).toISOString() })
    });
    assert.equal(r.status, 201);
    const { id } = await r.json();

    // Tercero (sin sesión): ve que existe y la fecha, pero no el "sobre" cifrado.
    const comoTercero = await fetch(`${base}/api/cartas/${id}`);
    const cuerpoTercero = await comoTercero.json();
    assert.equal(comoTercero.status, 200);
    assert.equal(cuerpoTercero.abierta, false);
    assert.equal("sobre" in cuerpoTercero, false);

    // Autor (con su token): sí ve el contenido, aunque siga cerrada.
    const comoAutor = await fetch(`${base}/api/cartas/${id}`, { headers: { Authorization: `Bearer ${token}` } });
    const cuerpoAutor = await comoAutor.json();
    assert.equal(comoAutor.status, 200);
    assert.equal(cuerpoAutor.propia, true);
    assert.ok(cuerpoAutor.sobre);
  });

  test("carta abierta (fecha pasada): cualquiera ve el contenido cifrado", async () => {
    const token = await crearUsuarioYToken();
    const r = await fetch(`${base}/api/cartas`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ destinatario: "Alguien", sobre: packValido(), abre_en: new Date(Date.now() - 1000).toISOString() })
    });
    assert.equal(r.status, 201);
    const { id } = await r.json();

    const comoTercero = await fetch(`${base}/api/cartas/${id}`);
    const cuerpoTercero = await comoTercero.json();
    assert.equal(cuerpoTercero.abierta, true);
    assert.ok(cuerpoTercero.sobre); // el "pack" sigue cifrado: solo la llave del cliente lo abre.
  });

  test("borrar carta: solo el autor puede, un tercero recibe 404", async () => {
    const token = await crearUsuarioYToken();
    const otroToken = await crearUsuarioYToken();
    const r = await fetch(`${base}/api/cartas`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ destinatario: "Alguien", sobre: packValido(), abre_en: new Date(Date.now() + 86400000).toISOString() })
    });
    const { id } = await r.json();

    const intentoAjeno = await fetch(`${base}/api/cartas/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${otroToken}` } });
    assert.equal(intentoAjeno.status, 404);

    const borradoPropio = await fetch(`${base}/api/cartas/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    assert.equal(borradoPropio.status, 200);
  });
});

describe("borrar cuenta", () => {
  test("DELETE /api/cuenta invalida la sesión (no se puede volver a usar el token)", async () => {
    const usuario = "cuenta_" + Date.now();
    const { cuerpo } = await registrar(usuario);
    const borrado = await fetch(`${base}/api/cuenta`, { method: "DELETE", headers: { Authorization: `Bearer ${cuerpo.token}` } });
    assert.equal(borrado.status, 200);

    const tras = await fetch(`${base}/api/mis-cartas`, { headers: { Authorization: `Bearer ${cuerpo.token}` } });
    assert.equal(tras.status, 401);
  });
});
