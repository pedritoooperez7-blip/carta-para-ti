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
    usuarios: [], // { id, usuario, clave_hash, creado, clave_publica, clave_publica_actualizada }
    sesiones: [], // { hash, usuario_id, expira }
    cartas: [], // { id, usuario_id, destinatario, tipo, abre_en, sobre, whatsapp, creado }
    fotos: [], // { carta_id, n, pack }
    intentos_auth: [], // { clave, creado }
    intentos_login: [], // { creado }
    entregas: [] // { id, carta_id, remitente_id, destinatario_id, mensaje_acompanamiento, estado, fecha_envio, fecha_lectura, llave_cifrada }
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

    // ---- entregas (Fase 1): rate limit con ventana variable ----
    if (q.startsWith("select count(*)::int as total from intentos_auth")) {
      const [clave, segundos] = params;
      const desde = now - Number(segundos) * 1000;
      const total = db.intentos_auth.filter((x) => x.clave === clave && new Date(x.creado).getTime() > desde).length;
      return { rows: [{ total }] };
    }

    // ---- entregas: buscar usuarios (prefijo, sin distinguir mayúsculas, sin ti) ----
    if (q.startsWith("select usuario from usuarios where usuario ilike")) {
      const [patron, yoId] = params;
      // patrón LIKE con \ como escape → expresión regular anclada
      let re = "";
      for (let i = 0; i < patron.length; i++) {
        const ch = patron[i];
        if (ch === "\\") { re += patron[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); continue; }
        if (ch === "%") { re += ".*"; continue; }
        if (ch === "_") { re += "."; continue; }
        re += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }
      const rx = new RegExp("^" + re + "$", "i");
      const rows = db.usuarios
        .filter((u) => rx.test(u.usuario) && u.id !== yoId)
        .sort((a, b) => (a.usuario < b.usuario ? -1 : a.usuario > b.usuario ? 1 : 0))
        .slice(0, 8)
        .map((u) => ({ usuario: u.usuario }));
      return { rows };
    }

    // ---- claves (Fase 2): subir / consultar clave pública ----
    if (q.startsWith("update usuarios set clave_publica = $1, clave_publica_actualizada = now()")) {
      const [clavePublica, id] = params;
      const u = db.usuarios.find((x) => x.id === id);
      if (u) { u.clave_publica = clavePublica; u.clave_publica_actualizada = new Date().toISOString(); }
      return { rows: [], rowCount: u ? 1 : 0 };
    }
    if (q.startsWith("select clave_publica from usuarios where usuario = $1")) {
      const [usuario] = params;
      const u = db.usuarios.find((x) => x.usuario === usuario);
      return { rows: u ? [{ clave_publica: u.clave_publica ?? null }] : [] };
    }

    // ---- entregas: carta propia / usuario destino ----
    if (q.startsWith("select id from cartas where id = $1 and usuario_id = $2")) {
      const [id, uid] = params;
      const c = db.cartas.find((x) => x.id === id && x.usuario_id === uid);
      return { rows: c ? [{ id: c.id }] : [] };
    }
    if (q.startsWith("select id, usuario from usuarios where usuario = $1")) {
      const [usuario] = params;
      const u = db.usuarios.find((x) => x.usuario === usuario);
      return { rows: u ? [{ id: u.id, usuario: u.usuario }] : [] };
    }

    // ---- entregas: crear (respeta unique carta+destinatario y remitente<>destinatario) ----
    if (q.startsWith("insert into entregas")) {
      const [cartaId, remitenteId, destinatarioId, mensaje, llaveCifrada] = params;
      if (remitenteId === destinatarioId) { const e = new Error("check"); e.code = "23514"; throw e; }
      if (!db.cartas.some((c) => c.id === cartaId)) { const e = new Error("fk"); e.code = "23503"; throw e; }
      if (db.entregas.some((x) => x.carta_id === cartaId && x.destinatario_id === destinatarioId)) {
        const e = new Error("entrega duplicada");
        e.code = "23505";
        throw e;
      }
      const row = {
        id: uuid(), carta_id: cartaId, remitente_id: remitenteId, destinatario_id: destinatarioId,
        mensaje_acompanamiento: mensaje ?? null, estado: "pendiente",
        fecha_envio: new Date().toISOString(), fecha_lectura: null,
        llave_cifrada: llaveCifrada ?? null // Fase 2: opcional, el servidor nunca la interpreta
      };
      db.entregas.push(row);
      return { rows: [{ id: row.id, estado: row.estado, fecha_envio: row.fecha_envio }], rowCount: 1 };
    }

    // ---- entregas: bandeja ----
    if (q.startsWith("update entregas set estado = 'entregada' where destinatario_id")) {
      const [uid] = params;
      let n = 0;
      for (const e of db.entregas) {
        if (e.destinatario_id === uid && e.estado === "pendiente") { e.estado = "entregada"; n++; }
      }
      return { rows: [], rowCount: n };
    }
    if (q.startsWith("select e.id, e.carta_id, u.usuario as remitente")) {
      const [uid, archivadas] = params;
      const rows = db.entregas
        .filter((e) => e.destinatario_id === uid && (e.estado === "archivada") === !!archivadas)
        .sort((a, b) => new Date(b.fecha_envio) - new Date(a.fecha_envio))
        .slice(0, 100)
        .map((e) => {
          const u = db.usuarios.find((x) => x.id === e.remitente_id);
          const c = db.cartas.find((x) => x.id === e.carta_id);
          return {
            id: e.id, carta_id: e.carta_id, remitente: u ? u.usuario : null,
            mensaje: e.mensaje_acompanamiento, estado: e.estado, fecha_envio: e.fecha_envio,
            fecha_lectura: e.fecha_lectura, destinatario: c.destinatario, abre_en: c.abre_en,
            llave_cifrada: e.llave_cifrada ?? null
          };
        });
      return { rows };
    }

    // ---- entregas: cambiar estado (solo el destinatario) ----
    if (q.startsWith("update entregas set estado = case when")) {
      const [estado, id, uid] = params;
      const e = db.entregas.find((x) => x.id === id && x.destinatario_id === uid);
      if (!e) return { rows: [], rowCount: 0 };
      const antesLectura = e.fecha_lectura;
      e.estado = estado === "entregada" && antesLectura ? "leida" : estado;
      if (estado === "leida") e.fecha_lectura = antesLectura || new Date().toISOString();
      return { rows: [{ id: e.id, estado: e.estado, fecha_lectura: e.fecha_lectura }], rowCount: 1 };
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
      db.entregas = db.entregas.filter((e) => e.remitente_id !== id && e.destinatario_id !== id && !idsCartas.includes(e.carta_id));
      return { rows: [], rowCount: antes - db.usuarios.length };
    }
    if (q.startsWith("delete from cartas where id") && q.includes("usuario_id")) {
      const [id, uid] = params;
      const antes = db.cartas.length;
      db.cartas = db.cartas.filter((c) => !(c.id === id && c.usuario_id === uid));
      db.fotos = db.fotos.filter((f) => f.carta_id !== id || antes === db.cartas.length);
      if (antes !== db.cartas.length) db.entregas = db.entregas.filter((e) => e.carta_id !== id);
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
