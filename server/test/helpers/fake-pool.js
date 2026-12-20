/**
 * Pool de PostgreSQL falso, en memoria, para pruebas de integración del API
 * sin necesitar una base de datos real. No es un motor SQL genérico: solo
 * reconoce las consultas exactas que usa `server/src/index.js`. Si cambias
 * una consulta en index.js, actualiza también el `match` correspondiente aquí
 * (el test fallará con un error claro "consulta no reconocida" si se te olvida).
 *
 * Uso típico en un test:
 *   import { crearPoolFalso } from "./helpers/fake-pool.js";
 *   import { _setPool } from "../src/db.js";
 *   _setPool(crearPoolFalso());
 *   const { app } = await import("../src/index.js");
 */
import crypto from "node:crypto";

function uuid() {
  return crypto.randomUUID();
}

export function crearPoolFalso() {
  const db = {
    usuarios: [], // { id, usuario, clave_hash, creado }
    sesiones: [], // { hash, usuario_id, expira }
    cartas: [], // { id, usuario_id, destinatario, tipo, abre_en, sobre, whatsapp, creado }
    fotos: [], // { carta_id, n, pack }
    intentos_auth: [], // { clave, creado }
    intentos_login: [] // { creado }
  };

  function norm(sql) {
    return sql.replace(/\s+/g, " ").trim();
  }

  async function query(sql, params = []) {
    const q = norm(sql);
    const now = Date.now();

    // ---- control de transacción (begin/commit/rollback del cliente) ----
    if (/^(begin|commit|rollback)$/i.test(q)) {
      return { rows: [], rowCount: 0 };
    }

    // ---- health / esquema (initDb en producción; los tests no lo llaman) ----
    if (q.startsWith("create table") || q.startsWith("alter table") || q.includes("create index")) {
      return { rows: [], rowCount: 0 };
    }

    // ---- auth middleware: sesión -> usuario ----
    if (q.startsWith("select u.id, u.usuario from sesiones s join usuarios u")) {
      const [tokenHash] = params;
      const s = db.sesiones.find((x) => x.hash === tokenHash && new Date(x.expira).getTime() > now);
      if (!s) return { rows: [] };
      const u = db.usuarios.find((x) => x.id === s.usuario_id);
      return { rows: u ? [{ id: u.id, usuario: u.usuario }] : [] };
    }

    // ---- usuarioOpcional ----
    if (q.startsWith("select usuario_id from sesiones where hash")) {
      const [tokenHash] = params;
      const s = db.sesiones.find((x) => x.hash === tokenHash && new Date(x.expira).getTime() > now);
      return { rows: s ? [{ usuario_id: s.usuario_id }] : [] };
    }

    // ---- rate limit: contar intentos ----
    if (q.startsWith("select count(*)::int as n from intentos_auth")) {
      const [clave] = params;
      const quinceMin = now - 15 * 60 * 1000;
      const n = db.intentos_auth.filter((x) => x.clave === clave && new Date(x.creado).getTime() > quinceMin).length;
      return { rows: [{ n }] };
    }
    if (q.startsWith("insert into intentos_auth")) {
      const [clave] = params;
      db.intentos_auth.push({ clave, creado: new Date().toISOString() });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("delete from intentos_auth")) {
      return { rows: [], rowCount: 0 };
    }
    if (q.startsWith("insert into intentos_login")) {
      db.intentos_login.push({ creado: new Date().toISOString() });
      return { rows: [], rowCount: 1 };
    }

    // ---- /api/hora: próxima apertura del usuario ----
    if (q.startsWith("select min(abre_en) as proxima from cartas")) {
      const [uid] = params;
      const futuras = db.cartas.filter((c) => c.usuario_id === uid && new Date(c.abre_en).getTime() > now);
      futuras.sort((a, b) => new Date(a.abre_en) - new Date(b.abre_en));
      return { rows: [{ proxima: futuras[0] ? futuras[0].abre_en : null }] };
    }

    // ---- /api/sobres ----
    if (q.startsWith("select id, destinatario, abre_en from cartas where usuario_id")) {
      const [uid] = params;
      const rows = db.cartas
        .filter((c) => c.usuario_id === uid)
        .sort((a, b) => new Date(b.creado) - new Date(a.creado))
        .map((c) => ({ id: c.id, destinatario: c.destinatario, abre_en: c.abre_en }));
      return { rows };
    }

    // ---- /api/mis-cartas ----
    if (q.startsWith("select id, destinatario, abre_en, tipo, creado from cartas where usuario_id")) {
      const [uid] = params;
      const rows = db.cartas
        .filter((c) => c.usuario_id === uid)
        .sort((a, b) => new Date(b.creado) - new Date(a.creado))
        .map((c) => ({ id: c.id, destinatario: c.destinatario, abre_en: c.abre_en, tipo: c.tipo, creado: c.creado }));
      return { rows };
    }

    // ---- /api/cartas/:id (detalle + autor) ----
    if (q.startsWith("select c.id, c.usuario_id, c.destinatario, c.abre_en, c.sobre, c.whatsapp, u.usuario")) {
      const [id] = params;
      const c = db.cartas.find((x) => x.id === id);
      if (!c) return { rows: [] };
      const u = db.usuarios.find((x) => x.id === c.usuario_id);
      const fotos = db.fotos.filter((f) => f.carta_id === c.id).length;
      return {
        rows: [{
          id: c.id, usuario_id: c.usuario_id, destinatario: c.destinatario, abre_en: c.abre_en,
          sobre: c.sobre, whatsapp: c.whatsapp, usuario: u ? u.usuario : null, fotos
        }]
      };
    }

    // ---- /api/cartas/:id/fotos/:n ----
    if (q.startsWith("select c.abre_en, c.usuario_id, f.pack from cartas c join fotos f")) {
      const [id, n] = params;
      const c = db.cartas.find((x) => x.id === id);
      const f = db.fotos.find((x) => x.carta_id === id && x.n === Number(n));
      if (!c || !f) return { rows: [] };
      return { rows: [{ abre_en: c.abre_en, usuario_id: c.usuario_id, pack: f.pack }] };
    }

    // ---- login: buscar usuario ----
    if (q.startsWith("select id, usuario, clave_hash from usuarios where usuario")) {
      const [usuario] = params;
      const u = db.usuarios.find((x) => x.usuario === usuario);
      return { rows: u ? [{ id: u.id, usuario: u.usuario, clave_hash: u.clave_hash }] : [] };
    }

    // ---- registro / login: crear sesión ----
    if (q.startsWith("insert into sesiones")) {
      const [tokenHash, usuarioId] = params;
      db.sesiones.push({ hash: tokenHash, usuario_id: usuarioId, expira: new Date(now + 30 * 86400000).toISOString() });
      return { rows: [], rowCount: 1 };
    }

    // ---- registro: crear usuario ----
    if (q.startsWith("insert into usuarios")) {
      const [usuario, claveHash] = params;
      if (db.usuarios.some((x) => x.usuario === usuario)) {
        const e = new Error("usuario duplicado");
        e.code = "23505";
        throw e;
      }
      const row = { id: uuid(), usuario, clave_hash: claveHash, creado: new Date().toISOString() };
      db.usuarios.push(row);
      return { rows: [{ id: row.id, usuario: row.usuario }], rowCount: 1 };
    }

    // ---- logout ----
    if (q.startsWith("delete from sesiones where hash")) {
      const [tokenHash] = params;
      const antes = db.sesiones.length;
      db.sesiones = db.sesiones.filter((x) => x.hash !== tokenHash);
      return { rows: [], rowCount: antes - db.sesiones.length };
    }

    // ---- cambiar clave: leer hash actual ----
    if (q.startsWith("select clave_hash from usuarios where id")) {
      const [id] = params;
      const u = db.usuarios.find((x) => x.id === id);
      return { rows: u ? [{ clave_hash: u.clave_hash }] : [] };
    }
    if (q.startsWith("update usuarios set clave_hash")) {
      const [nuevoHash, id] = params;
      const u = db.usuarios.find((x) => x.id === id);
      if (u) u.clave_hash = nuevoHash;
      return { rows: [], rowCount: u ? 1 : 0 };
    }
    if (q.startsWith("delete from sesiones where usuario_id")) {
      const [uid] = params;
      const antes = db.sesiones.length;
      db.sesiones = db.sesiones.filter((x) => x.usuario_id !== uid);
      return { rows: [], rowCount: antes - db.sesiones.length };
    }

    // ---- crear carta ----
    if (q.startsWith("insert into cartas")) {
      const [id, usuarioId, destinatario, abreEn, sobreJson, whatsapp] = params;
      db.cartas.push({
        id, usuario_id: usuarioId, destinatario, tipo: "sobre",
        abre_en: new Date(abreEn).toISOString(), sobre: JSON.parse(sobreJson),
        whatsapp: whatsapp || null, creado: new Date().toISOString()
      });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("insert into fotos")) {
      const [cartaId, n, packJson] = params;
      db.fotos.push({ carta_id: cartaId, n: Number(n), pack: JSON.parse(packJson) });
      return { rows: [], rowCount: 1 };
    }

    // ---- borrar cuenta / carta ----
    if (q.startsWith("delete from usuarios where id")) {
      const [id] = params;
      const antes = db.usuarios.length;
      db.usuarios = db.usuarios.filter((x) => x.id !== id);
      // CASCADE simulado: también se van sus sesiones y cartas (y fotos de esas cartas).
      const idsCartas = db.cartas.filter((c) => c.usuario_id === id).map((c) => c.id);
      db.sesiones = db.sesiones.filter((x) => x.usuario_id !== id);
      db.cartas = db.cartas.filter((c) => c.usuario_id !== id);
      db.fotos = db.fotos.filter((f) => !idsCartas.includes(f.carta_id));
      return { rows: [], rowCount: antes - db.usuarios.length };
    }
    if (q.startsWith("delete from cartas where id") && q.includes("usuario_id")) {
      const [id, uid] = params;
      const antes = db.cartas.length;
      db.cartas = db.cartas.filter((c) => !(c.id === id && c.usuario_id === uid));
      db.fotos = db.fotos.filter((f) => f.carta_id !== id || antes === db.cartas.length);
      return { rows: [], rowCount: antes - db.cartas.length };
    }

    // ---- transacción (begin/commit/rollback ya los maneja el cliente, ver abajo) ----

    throw new Error("fake-pool: consulta no reconocida -> " + q);
  }

  return {
    query,
    async connect() {
      return {
        query,
        release() {}
      };
    }
  };
}
