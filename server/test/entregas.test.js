/**
 * Fase 1: entrega interna de cartas. Prueba los manejadores de src/entregas.js con peticiones y
 * respuestas simuladas y el pool de PostgreSQL en memoria (helpers/fake-pool.js): no hace falta
 * red, ni base de datos, ni levantar Express. Cubre reglas de acceso, validaciones, rate-limit,
 * estados y borrado en cascada.
 *
 * Ejecutar: cd server && npm test
 */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { _setPool, pool } from "../src/db.js";
import { crearPoolFalso } from "./helpers/fake-pool.js";

_setPool(crearPoolFalso());
const E = await import("../src/entregas.js");

function crearRes() {
  return {
    codigo: 200, cuerpo: undefined, cabeceras: {},
    status(c) { this.codigo = c; return this; },
    json(b) { this.cuerpo = b; return this; },
    set(k, v) { this.cabeceras[k] = v; return this; }
  };
}
async function llamar(handler, { usuario, query = {}, body = {}, params = {} }) {
  const res = crearRes();
  await handler({ usuario, query, body, params }, res);
  return res;
}
async function crearUsuario(nombre) {
  const { rows } = await pool.query("insert into usuarios (usuario, clave_hash) values ($1, $2) returning id, usuario", [nombre, "hash"]);
  return { id: rows[0].id, usuario: rows[0].usuario };
}
async function crearCarta(autor, { destinatario = "Mamá", abreEn = new Date(Date.now() - 1000) } = {}) {
  const id = crypto.randomBytes(9).toString("base64url");
  await pool.query(
    "insert into cartas (id, usuario_id, destinatario, tipo, abre_en, sobre, whatsapp) values ($1, $2, $3, 'sobre', $4, $5, $6)",
    [id, autor.id, destinatario, abreEn, JSON.stringify({ s: "x", i: "y", c: "z" }), null]
  );
  return id;
}

let ana, beto, carla, cartaAna;
beforeEach(async () => {
  _setPool(crearPoolFalso()); // base limpia en cada prueba
  ana = await crearUsuario("ana");
  beto = await crearUsuario("Beto");
  carla = await crearUsuario("carla_m");
  cartaAna = await crearCarta(ana);
});

describe("montarEntregas", () => {
  test("registra las 4 rutas, con sesión, y PATCH para el estado", () => {
    const rutas = [];
    const app = {};
    for (const m of ["get", "post", "patch"]) app[m] = (path, ...fns) => rutas.push({ m, path, n: fns.length });
    E.montarEntregas(app, { auth: async (req, res, next) => next(), wrap: (f) => f });
    assert.deepEqual(rutas.map((r) => `${r.m} ${r.path}`).sort(), [
      "get /api/cartas-recibidas", "get /api/usuarios/buscar",
      "patch /api/entregas/:id", "post /api/entregar-carta"
    ]);
    assert.ok(rutas.every((r) => r.n === 2), "cada ruta lleva auth + manejador");
  });
});

describe("GET /api/usuarios/buscar", () => {
  test("menos de 3 letras: lista vacía y no gasta cupo", async () => {
    const r = await llamar(E.buscarUsuarios, { usuario: ana, query: { q: "be" } });
    assert.deepEqual(r.cuerpo, []);
  });

  test("busca por prefijo sin distinguir mayúsculas y solo devuelve el nombre", async () => {
    const r = await llamar(E.buscarUsuarios, { usuario: ana, query: { q: "bet" } });
    assert.equal(r.codigo, 200);
    assert.deepEqual(r.cuerpo, [{ usuario: "Beto" }]);
  });

  test("no es búsqueda 'contiene': «eto» no encuentra a Beto", async () => {
    const r = await llamar(E.buscarUsuarios, { usuario: ana, query: { q: "eto" } });
    assert.deepEqual(r.cuerpo, []);
  });

  test("no te devuelve a ti mismo", async () => {
    const r = await llamar(E.buscarUsuarios, { usuario: ana, query: { q: "ana" } });
    assert.deepEqual(r.cuerpo, []);
  });

  test("los comodines de LIKE se tratan como texto (no listan a todos)", async () => {
    for (const q of ["%%%", "___", "car%"]) {
      const r = await llamar(E.buscarUsuarios, { usuario: ana, query: { q } });
      assert.deepEqual(r.cuerpo, [], `q=${q}`);
    }
    const r = await llamar(E.buscarUsuarios, { usuario: ana, query: { q: "carla_" } });
    assert.deepEqual(r.cuerpo, [{ usuario: "carla_m" }]);
  });

  test("q repetido o con forma rara no rompe (se ignora)", async () => {
    const r = await llamar(E.buscarUsuarios, { usuario: ana, query: { q: ["bet", "car"] } });
    assert.deepEqual(r.cuerpo, []);
    const r2 = await llamar(E.buscarUsuarios, { usuario: ana, query: { q: { a: 1 } } });
    assert.deepEqual(r2.cuerpo, []);
  });

  test("máximo 8 resultados", async () => {
    for (let i = 0; i < 12; i++) await crearUsuario("marta" + String(i).padStart(2, "0"));
    const r = await llamar(E.buscarUsuarios, { usuario: ana, query: { q: "mar" } });
    assert.equal(r.cuerpo.length, 8);
  });

  test("rate limit: 30 búsquedas por minuto y la 31 recibe 429 con Retry-After", async () => {
    for (let i = 0; i < E.LIMITES.buscar.tope; i++) {
      const r = await llamar(E.buscarUsuarios, { usuario: ana, query: { q: "bet" } });
      assert.equal(r.codigo, 200, `búsqueda ${i + 1}`);
    }
    const r = await llamar(E.buscarUsuarios, { usuario: ana, query: { q: "bet" } });
    assert.equal(r.codigo, 429);
    assert.equal(r.cuerpo.error, "espera");
    assert.ok(Number(r.cabeceras["Retry-After"]) > 0);
    // El límite es por usuario: otro usuario sigue pudiendo buscar.
    const otra = await llamar(E.buscarUsuarios, { usuario: beto, query: { q: "ana" } });
    assert.equal(otra.codigo, 200);
  });
});

describe("POST /api/entregar-carta", () => {
  const enviar = (usuario, body) => llamar(E.entregarCarta, { usuario, body });

  test("envía una carta propia a otro usuario (201) con mensaje opcional", async () => {
    const r = await enviar(ana, { carta_id: cartaAna, usuario: "Beto", mensaje: "  Ábrela con calma  " });
    assert.equal(r.codigo, 201);
    assert.equal(r.cuerpo.estado, "pendiente");
    assert.equal(r.cuerpo.usuario, "Beto");
    const bandeja = await llamar(E.cartasRecibidas, { usuario: beto });
    assert.equal(bandeja.cuerpo[0].mensaje, "Ábrela con calma");
  });

  test("sin mensaje o con mensaje vacío se guarda null", async () => {
    await enviar(ana, { carta_id: cartaAna, usuario: "Beto", mensaje: "   " });
    const bandeja = await llamar(E.cartasRecibidas, { usuario: beto });
    assert.equal(bandeja.cuerpo[0].mensaje, null);
  });

  test("no se puede enviar una carta ajena (404, sin revelar si existe)", async () => {
    const r = await enviar(beto, { carta_id: cartaAna, usuario: "carla_m" });
    assert.equal(r.codigo, 404);
    assert.equal(r.cuerpo.error, "carta_no_encontrada");
  });

  test("destinatario inexistente: 404", async () => {
    const r = await enviar(ana, { carta_id: cartaAna, usuario: "nadie" });
    assert.equal(r.codigo, 404);
    assert.equal(r.cuerpo.error, "usuario_no_encontrado");
  });

  test("no se puede enviar a uno mismo", async () => {
    const r = await enviar(ana, { carta_id: cartaAna, usuario: "ana" });
    assert.equal(r.codigo, 400);
    assert.equal(r.cuerpo.error, "a_ti_mismo");
  });

  test("la misma carta a la misma persona dos veces: 409", async () => {
    assert.equal((await enviar(ana, { carta_id: cartaAna, usuario: "Beto" })).codigo, 201);
    const r = await enviar(ana, { carta_id: cartaAna, usuario: "Beto" });
    assert.equal(r.codigo, 409);
    assert.equal(r.cuerpo.error, "ya_entregada");
    // …pero sí se puede enviar a otra persona.
    assert.equal((await enviar(ana, { carta_id: cartaAna, usuario: "carla_m" })).codigo, 201);
  });

  test("validaciones: carta_id, usuario y mensaje", async () => {
    assert.equal((await enviar(ana, { usuario: "Beto" })).cuerpo.error, "carta");
    assert.equal((await enviar(ana, { carta_id: "../x", usuario: "Beto" })).cuerpo.error, "carta");
    assert.equal((await enviar(ana, { carta_id: cartaAna })).cuerpo.error, "usuario");
    assert.equal((await enviar(ana, { carta_id: cartaAna, usuario: "x".repeat(61) })).cuerpo.error, "usuario");
    assert.equal((await enviar(ana, { carta_id: cartaAna, usuario: "Beto", mensaje: "a".repeat(281) })).cuerpo.error, "mensaje");
    assert.equal((await enviar(ana, { carta_id: cartaAna, usuario: "Beto", mensaje: 42 })).cuerpo.error, "mensaje");
    assert.equal((await enviar(ana, { carta_id: cartaAna, usuario: "Beto", mensaje: "a".repeat(280) })).codigo, 201);
  });

  test("el carácter NUL se elimina (PostgreSQL lo rechazaría con un 500)", async () => {
    await enviar(ana, { carta_id: cartaAna, usuario: "Beto", mensaje: "hola\u0000 mundo" });
    const bandeja = await llamar(E.cartasRecibidas, { usuario: beto });
    assert.equal(bandeja.cuerpo[0].mensaje, "hola mundo");
  });

  test("rate limit: 15 envíos por hora y el 16 recibe 429", async () => {
    for (let i = 0; i < E.LIMITES.entregar.tope; i++) {
      const c = await crearCarta(ana);
      const r = await enviar(ana, { carta_id: c, usuario: "Beto" });
      assert.equal(r.codigo, 201, `envío ${i + 1}`);
    }
    const c = await crearCarta(ana);
    const r = await enviar(ana, { carta_id: c, usuario: "Beto" });
    assert.equal(r.codigo, 429);
    assert.equal(r.cuerpo.error, "espera");
  });
});

describe("GET /api/cartas-recibidas", () => {
  test("solo ve sus cartas; lo pendiente pasa a entregada; no hay contenido cifrado", async () => {
    await llamar(E.entregarCarta, { usuario: ana, body: { carta_id: cartaAna, usuario: "Beto", mensaje: "hola" } });
    const otra = await llamar(E.cartasRecibidas, { usuario: carla });
    assert.deepEqual(otra.cuerpo, [], "un tercero no ve la entrega");
    const remitente = await llamar(E.cartasRecibidas, { usuario: ana });
    assert.deepEqual(remitente.cuerpo, [], "el remitente no la ve en su bandeja");

    const r = await llamar(E.cartasRecibidas, { usuario: beto });
    assert.equal(r.cuerpo.length, 1);
    const e = r.cuerpo[0];
    assert.equal(e.estado, "entregada");
    assert.equal(e.remitente, "ana");
    assert.equal(e.carta_id, cartaAna);
    assert.equal(e.destinatario, "Mamá");
    assert.equal(e.abierta, true);
    assert.equal(e.fecha_lectura, null);
    for (const prohibido of ["sobre", "llave", "fotos", "whatsapp", "remitente_id", "destinatario_id"]) {
      assert.ok(!(prohibido in e), `no debe exponer ${prohibido}`);
    }
  });

  test("carta con fecha futura: abierta=false", async () => {
    const futura = await crearCarta(ana, { abreEn: new Date(Date.now() + 86400000) });
    await llamar(E.entregarCarta, { usuario: ana, body: { carta_id: futura, usuario: "Beto" } });
    const r = await llamar(E.cartasRecibidas, { usuario: beto });
    assert.equal(r.cuerpo[0].abierta, false);
  });

  test("las más recientes primero y archivadas aparte", async () => {
    const c2 = await crearCarta(ana, { destinatario: "Papá" });
    await llamar(E.entregarCarta, { usuario: ana, body: { carta_id: cartaAna, usuario: "Beto" } });
    await new Promise((ok) => setTimeout(ok, 5));
    await llamar(E.entregarCarta, { usuario: ana, body: { carta_id: c2, usuario: "Beto" } });
    let r = await llamar(E.cartasRecibidas, { usuario: beto });
    assert.deepEqual(r.cuerpo.map((x) => x.destinatario), ["Papá", "Mamá"]);

    await llamar(E.actualizarEntrega, { usuario: beto, params: { id: r.cuerpo[0].id }, body: { estado: "archivada" } });
    r = await llamar(E.cartasRecibidas, { usuario: beto });
    assert.deepEqual(r.cuerpo.map((x) => x.destinatario), ["Mamá"]);
    const arch = await llamar(E.cartasRecibidas, { usuario: beto, query: { estado: "archivadas" } });
    assert.deepEqual(arch.cuerpo.map((x) => x.destinatario), ["Papá"]);
  });
});

describe("PATCH /api/entregas/:id", () => {
  async function entregaDeBeto() {
    await llamar(E.entregarCarta, { usuario: ana, body: { carta_id: cartaAna, usuario: "Beto" } });
    return (await llamar(E.cartasRecibidas, { usuario: beto })).cuerpo[0].id;
  }
  const patch = (usuario, id, estado) => llamar(E.actualizarEntrega, { usuario, params: { id }, body: { estado } });

  test("leida guarda fecha_lectura y no la pisa al repetir", async () => {
    const id = await entregaDeBeto();
    const a = await patch(beto, id, "leida");
    assert.equal(a.codigo, 200);
    assert.equal(a.cuerpo.estado, "leida");
    assert.ok(a.cuerpo.fecha_lectura);
    await new Promise((ok) => setTimeout(ok, 5));
    const b = await patch(beto, id, "leida");
    assert.equal(b.cuerpo.fecha_lectura, a.cuerpo.fecha_lectura);
  });

  test("restaurar una ya leída con «entregada» la deja como leída", async () => {
    const id = await entregaDeBeto();
    await patch(beto, id, "leida");
    await patch(beto, id, "archivada");
    const r = await patch(beto, id, "entregada");
    assert.equal(r.cuerpo.estado, "leida");
  });

  test("restaurar una archivada que nunca se leyó la deja como entregada", async () => {
    const id = await entregaDeBeto();
    await patch(beto, id, "archivada");
    const r = await patch(beto, id, "entregada");
    assert.equal(r.cuerpo.estado, "entregada");
    assert.equal(r.cuerpo.fecha_lectura, null);
  });

  test("solo el destinatario puede cambiarla: remitente y terceros reciben 404", async () => {
    const id = await entregaDeBeto();
    assert.equal((await patch(ana, id, "leida")).codigo, 404);
    assert.equal((await patch(carla, id, "archivada")).codigo, 404);
    const aun = await llamar(E.cartasRecibidas, { usuario: beto });
    assert.equal(aun.cuerpo[0].estado, "entregada");
  });

  test("estado inválido (incluido «pendiente») y id inválido", async () => {
    const id = await entregaDeBeto();
    for (const estado of ["pendiente", "borrada", "", undefined, 5]) {
      const r = await patch(beto, id, estado);
      assert.equal(r.codigo, 400, String(estado));
      assert.equal(r.cuerpo.error, "estado");
    }
    assert.equal((await patch(beto, "no-es-uuid", "leida")).codigo, 404);
    assert.equal((await patch(beto, crypto.randomUUID(), "leida")).codigo, 404);
  });
});

describe("borrado en cascada", () => {
  test("si el autor borra la carta, la entrega desaparece de la bandeja", async () => {
    await llamar(E.entregarCarta, { usuario: ana, body: { carta_id: cartaAna, usuario: "Beto" } });
    await pool.query("delete from cartas where id = $1 and usuario_id = $2", [cartaAna, ana.id]);
    const r = await llamar(E.cartasRecibidas, { usuario: beto });
    assert.deepEqual(r.cuerpo, []);
  });

  test("si el destinatario borra su cuenta, la carta original del autor sigue ahí", async () => {
    await llamar(E.entregarCarta, { usuario: ana, body: { carta_id: cartaAna, usuario: "Beto" } });
    await pool.query("delete from usuarios where id = $1", [beto.id]);
    const c = await pool.query("select id from cartas where id = $1 and usuario_id = $2", [cartaAna, ana.id]);
    assert.equal(c.rows.length, 1);
  });
});
