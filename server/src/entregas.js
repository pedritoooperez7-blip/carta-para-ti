/**
 * Entrega interna de cartas (Fase 1) + apertura automática (Fase 2).
 *
 * Un usuario registrado puede enviar una de SUS cartas a otro usuario registrado. La carta sigue
 * cifrada en el cliente y el servidor sigue sin ver ni el texto ni la llave: una «entrega» solo
 * apunta a la carta.
 *
 * Fase 2: si el remitente conoce la llave de la carta y el destinatario ya subió su clave pública
 * (ver `claves.js`), el CLIENTE cifra esa llave con la clave pública del destinatario (RSA-OAEP) y
 * la manda en `llave_cifrada`. El servidor solo la guarda y la devuelve tal cual: no puede
 * descifrarla (no tiene la clave privada). Si no llega `llave_cifrada` (remitente sin la llave a
 * mano, destinatario sin clave pública, o entregas de antes de esta fase), el destinatario sigue
 * necesitando la llave manual, igual que en Fase 1.
 *
 * Este módulo no importa Express: exporta los manejadores y `montarEntregas(app, { auth, wrap })`
 * los registra. Así index.js solo añade una línea y los manejadores se pueden probar sin HTTP.
 *
 * Endpoints (todos con sesión):
 *   GET   /api/usuarios/buscar?q=        → [{ usuario }]            (prefijo, mín. 3 letras, máx. 8)
 *   POST  /api/entregar-carta            → 201 { id, estado, fecha_envio, usuario }
 *                                          body: { carta_id, usuario, mensaje?, llave_cifrada? }
 *   GET   /api/cartas-recibidas          → [{ id, carta_id, remitente, mensaje, estado, ... }]
 *                                          ?estado=archivadas para ver las archivadas
 *   PATCH /api/entregas/:id              → { id, estado, fecha_lectura }
 *                                          body: { estado: "leida" | "archivada" | "entregada" }
 *
 * Fase 4: contactos frecuentes. No hay tabla nueva: se agrega `entregas` (a quién le enviaste +
 * quién te envió) en caliente. Sin `q` da los más frecuentes/recientes (lista rápida al abrir el
 * modal de envío); con `q` filtra SOLO dentro de tus contactos (no busca entre todos los usuarios;
 * para eso sigue estando /api/usuarios/buscar).
 *   GET   /api/contactos?q=              → [{ usuario, veces, ultima_vez }]
 *
 * Fase 5: cartas programadas. POST /api/entregar-carta acepta `programada_para` (ISO futuro).
 * La entrega se crea ya, pero GET /api/cartas-recibidas solo la muestra cuando
 * programada_para is null o ya pasó. No hace falta cron: es evaluación perezosa.
 * El remitente puede reprogramar o cancelar mientras siga siendo futura:
 *   PATCH  /api/mis-entregas/:id   body { programada_para }  → nueva fecha (futura)
 *   DELETE /api/mis-entregas/:id   → cancela la entrega programada
 */
import { pool } from "./db.js";

export const MAX_MENSAJE = 280;
export const MIN_BUSQUEDA = 3;
export const MAX_RESULTADOS = 8;
export const MAX_RECIBIDAS = 100;
export const MAX_CONTACTOS = 20; // sin q: tope de la lista rápida (pensada para ~8 en pantalla)
// Límites por usuario (sesión), con ventana deslizante en la tabla intentos_auth.
export const LIMITES = {
  buscar: { tope: 30, segundos: 60 }, // 30 búsquedas por minuto
  entregar: { tope: 15, segundos: 3600 } // 15 envíos por hora
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_CARTA = /^[A-Za-z0-9_-]{1,40}$/;
const ESTADOS_PATCH = new Set(["entregada", "leida", "archivada"]);
// Fase 2: la llave de la carta cifrada con RSA-OAEP para el destinatario, en base64url.
// 2000 caracteres cubre con margen incluso una clave pública de 4096 bits.
const MAX_LLAVE_CIFRADA = 2000;
const B64URL_LLAVE = /^[A-Za-z0-9_-]+$/;

// PostgreSQL rechaza el carácter NUL en texto (error 22021 → 500): se quita antes de usar entradas.
const sinNul = (s) => String(s).replace(/\u0000/g, "");
const largo = (s) => Array.from(s).length;
const soloTexto = (v) => (typeof v === "string" ? sinNul(v) : "");
// Escapa los comodines de LIKE para que "a_b%" se busque literalmente.
const escaparLike = (s) => s.replace(/[\\%_]/g, "\\$&");

/** ¿Ya gastó este usuario su cupo en esa ventana? (no anota nada) */
async function superaLimite(clave, { tope, segundos }) {
  const { rows } = await pool.query(
    `select count(*)::int as total from intentos_auth
     where clave = $1 and creado > now() - make_interval(secs => $2)`,
    [clave, segundos]
  );
  return rows[0].total >= tope;
}

async function anotar(clave) {
  await pool.query("insert into intentos_auth (clave) values ($1)", [clave]);
  if (Math.random() < 0.05) {
    await pool.query("delete from intentos_auth where creado < now() - interval '1 day'");
  }
}

function demasiadas(res, { segundos }) {
  res.set("Retry-After", String(Math.min(segundos, 3600)));
  return res.status(429).json({ error: "espera" });
}

// ---------- GET /api/usuarios/buscar?q= ----------
// Privacidad: solo se devuelve el nombre de usuario (nunca el id ni la fecha de alta), por prefijo,
// con un mínimo de letras, un máximo de resultados, sin incluirte a ti y con límite de peticiones.
export async function buscarUsuarios(req, res) {
  const q = soloTexto(req.query?.q).trim().slice(0, 60);
  if (largo(q) < MIN_BUSQUEDA) return res.json([]);

  const clave = `buscar:u:${req.usuario.id}`;
  if (await superaLimite(clave, LIMITES.buscar)) return demasiadas(res, LIMITES.buscar);
  await anotar(clave);

  const { rows } = await pool.query(
    `select usuario from usuarios
     where usuario ilike $1 escape '\\' and id <> $2
     order by usuario asc limit ${MAX_RESULTADOS}`,
    [escaparLike(q) + "%", req.usuario.id]
  );
  res.json(rows.map((r) => ({ usuario: r.usuario })));
}

// ---------- GET /api/contactos?q= ----------
// Agrega `entregas` en caliente: cuenta con quién intercambiaste cartas (en cualquiera de los dos
// sentidos) y cuándo fue la última vez. Sin `q`: los más frecuentes/recientes primero (lista rápida).
// Con `q`: filtra por prefijo DENTRO de esos contactos (no es una búsqueda global de usuarios).
export async function listarContactos(req, res) {
  const q = soloTexto(req.query?.q).trim().slice(0, 60);

  const clave = `contactos:u:${req.usuario.id}`;
  if (await superaLimite(clave, LIMITES.buscar)) return demasiadas(res, LIMITES.buscar);
  await anotar(clave);

  const params = [req.usuario.id];
  let filtroUsuario = "";
  if (q) {
    filtroUsuario = "and u.usuario ilike $2 escape '\\'";
    params.push(escaparLike(q) + "%");
  }

  const { rows } = await pool.query(
    `with contacto as (
       select destinatario_id as otro_id, fecha_envio from entregas where remitente_id = $1
       union all
       select remitente_id as otro_id, fecha_envio from entregas where destinatario_id = $1
     )
     select u.usuario, count(*)::int as veces, max(c.fecha_envio) as ultima_vez
     from contacto c
     join usuarios u on u.id = c.otro_id
     where true ${filtroUsuario}
     group by u.usuario
     order by veces desc, ultima_vez desc
     limit ${MAX_CONTACTOS}`,
    params
  );
  res.json(rows.map((r) => ({ usuario: r.usuario, veces: r.veces, ultima_vez: r.ultima_vez })));
}

// ---------- POST /api/entregar-carta ----------
export async function entregarCarta(req, res) {
  const cartaId = soloTexto(req.body?.carta_id);
  if (!ID_CARTA.test(cartaId)) return res.status(400).json({ error: "carta" });

  const usuario = soloTexto(req.body?.usuario).trim();
  if (!usuario || largo(usuario) > 60) return res.status(400).json({ error: "usuario" });

  let mensaje = null;
  if (req.body?.mensaje != null && req.body.mensaje !== "") {
    if (typeof req.body.mensaje !== "string") return res.status(400).json({ error: "mensaje" });
    mensaje = sinNul(req.body.mensaje).trim();
    if (largo(mensaje) > MAX_MENSAJE) return res.status(400).json({ error: "mensaje" });
    if (!mensaje) mensaje = null;
  }

  // Fase 2: opcional. El cliente ya la cifró con la clave pública del destinatario; aquí
  // solo se valida la forma (base64url) y el tamaño, nunca se interpreta su contenido.
  let llaveCifrada = null;
  if (req.body?.llave_cifrada != null && req.body.llave_cifrada !== "") {
    if (typeof req.body.llave_cifrada !== "string") return res.status(400).json({ error: "llave_cifrada" });
    llaveCifrada = sinNul(req.body.llave_cifrada).trim();
    if (!llaveCifrada || llaveCifrada.length > MAX_LLAVE_CIFRADA || !B64URL_LLAVE.test(llaveCifrada)) {
      return res.status(400).json({ error: "llave_cifrada" });
    }
  }

  // Fase 5: programar entrega (opcional). Debe ser futura (máx. 1 año).
  // Vacía o casi ahora → entrega inmediata (programada_para = null).
  let programadaPara = null;
  if (req.body?.programada_para != null && req.body.programada_para !== "") {
    if (typeof req.body.programada_para !== "string") return res.status(400).json({ error: "programada_para" });
    const raw = sinNul(req.body.programada_para).trim();
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return res.status(400).json({ error: "programada_para" });
    const ahora = Date.now();
    const max = ahora + 365 * 24 * 60 * 60 * 1000;
    if (d.getTime() <= ahora + 60 * 1000) {
      programadaPara = null; // menos de 1 min → inmediata
    } else if (d.getTime() > max) {
      return res.status(400).json({ error: "programada_para_lejos" });
    } else {
      programadaPara = d.toISOString();
    }
  }

  const clave = `entrega:u:${req.usuario.id}`;
  if (await superaLimite(clave, LIMITES.entregar)) return demasiadas(res, LIMITES.entregar);
  await anotar(clave);

  // Solo se pueden enviar cartas propias.
  const carta = await pool.query(
    "select id from cartas where id = $1 and usuario_id = $2",
    [cartaId, req.usuario.id]
  );
  if (!carta.rows[0]) return res.status(404).json({ error: "carta_no_encontrada" });

  const dest = await pool.query("select id, usuario from usuarios where usuario = $1", [usuario]);
  if (!dest.rows[0]) return res.status(404).json({ error: "usuario_no_encontrado" });
  if (dest.rows[0].id === req.usuario.id) return res.status(400).json({ error: "a_ti_mismo" });

  try {
    const { rows } = await pool.query(
      `insert into entregas (carta_id, remitente_id, destinatario_id, mensaje_acompanamiento, llave_cifrada, programada_para)
       values ($1, $2, $3, $4, $5, $6) returning id, estado, fecha_envio, programada_para`,
      [cartaId, req.usuario.id, dest.rows[0].id, mensaje, llaveCifrada, programadaPara]
    );
    res.status(201).json({
      id: rows[0].id,
      estado: rows[0].estado,
      fecha_envio: rows[0].fecha_envio,
      programada_para: rows[0].programada_para || null,
      usuario: dest.rows[0].usuario
    });
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "ya_entregada" });
    // La carta se borró justo ahora (FK) o el usuario destino desapareció.
    if (e.code === "23503") return res.status(404).json({ error: "carta_no_encontrada" });
    throw e;
  }
}

// ---------- GET /api/cartas-recibidas ----------
// Al pedir la bandeja, lo «pendiente» que YA corresponde (no programado a futuro)
// pasa a «entregada». Las programadas futuras no se muestran todavía.
export async function cartasRecibidas(req, res) {
  const archivadas = req.query?.estado === "archivadas";
  await pool.query(
    `update entregas set estado = 'entregada'
     where destinatario_id = $1 and estado = 'pendiente'
       and (programada_para is null or programada_para <= now())`,
    [req.usuario.id]
  );
  const { rows } = await pool.query(
    `select e.id, e.carta_id, u.usuario as remitente, e.mensaje_acompanamiento as mensaje,
            e.estado, e.fecha_envio, e.fecha_lectura, c.destinatario, c.abre_en, e.llave_cifrada,
            c.respuesta_a, (co.usuario_id = $1) as es_respuesta_a_mia, e.programada_para
     from entregas e
     join usuarios u on u.id = e.remitente_id
     join cartas c on c.id = e.carta_id
     left join cartas co on co.id = c.respuesta_a
     where e.destinatario_id = $1
       and (e.estado = 'archivada') = $2
       and (e.programada_para is null or e.programada_para <= now())
     order by e.fecha_envio desc limit ${MAX_RECIBIDAS}`,
    [req.usuario.id, archivadas]
  );
  // Nunca se devuelve el contenido de la carta: solo se abre por su enlace. `llave_cifrada`
  // (Fase 2) viaja tal cual: solo la clave PRIVADA del destinatario, que nunca sale de su
  // dispositivo, puede descifrarla; el servidor no puede leer la llave de la carta con esto.
  res.json(rows.map((r) => ({
    id: r.id,
    carta_id: r.carta_id,
    remitente: r.remitente,
    mensaje: r.mensaje,
    estado: r.estado,
    fecha_envio: r.fecha_envio,
    fecha_lectura: r.fecha_lectura,
    destinatario: r.destinatario,
    abre_en: r.abre_en,
    abierta: Date.now() >= new Date(r.abre_en).getTime(),
    llave_cifrada: r.llave_cifrada || null,
    es_respuesta: !!r.respuesta_a,
    es_respuesta_a_mia: !!r.es_respuesta_a_mia,
    programada_para: r.programada_para || null
  })));
}

// ---------- PATCH /api/entregas/:id ----------
// Solo el destinatario. Si ya hay fecha_lectura, «entregada» se guarda como «leida» (no vuelve a «nueva»).
export async function actualizarEntrega(req, res) {
  if (!UUID.test(String(req.params.id))) return res.status(404).json({ error: "no_existe" });
  const estado = typeof req.body?.estado === "string" ? req.body.estado : "";
  if (!ESTADOS_PATCH.has(estado)) return res.status(400).json({ error: "estado" });

  const { rows } = await pool.query(
    `update entregas set
       estado = case when $1::text = 'entregada' and fecha_lectura is not null then 'leida' else $1::text end,
       fecha_lectura = case when $1::text = 'leida' then coalesce(fecha_lectura, now()) else fecha_lectura end
     where id = $2 and destinatario_id = $3
     returning id, estado, fecha_lectura`,
    [estado, req.params.id, req.usuario.id]
  );
  if (!rows[0]) return res.status(404).json({ error: "no_existe" });
  res.json(rows[0]);
}

// ---------- PATCH /api/mis-entregas/:id ----------
// Solo el remitente. Solo si aún está programada a futuro. Cambia la fecha de entrega.
export async function reprogramarEntrega(req, res) {
  if (!UUID.test(String(req.params.id))) return res.status(404).json({ error: "no_existe" });

  if (req.body?.programada_para == null || req.body.programada_para === "") {
    return res.status(400).json({ error: "programada_para" });
  }
  if (typeof req.body.programada_para !== "string") return res.status(400).json({ error: "programada_para" });
  const raw = sinNul(req.body.programada_para).trim();
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return res.status(400).json({ error: "programada_para" });
  const ahora = Date.now();
  const max = ahora + 365 * 24 * 60 * 60 * 1000;
  if (d.getTime() <= ahora + 60 * 1000) return res.status(400).json({ error: "programada_para" });
  if (d.getTime() > max) return res.status(400).json({ error: "programada_para_lejos" });
  const programadaPara = d.toISOString();

  const { rows } = await pool.query(
    `update entregas set programada_para = $1
     where id = $2 and remitente_id = $3
       and programada_para is not null and programada_para > now()
     returning id, programada_para, estado`,
    [programadaPara, req.params.id, req.usuario.id]
  );
  if (!rows[0]) return res.status(404).json({ error: "no_existe" });
  res.json({
    id: rows[0].id,
    programada_para: rows[0].programada_para,
    estado: rows[0].estado
  });
}

// ---------- DELETE /api/mis-entregas/:id ----------
// Solo el remitente. Solo si aún está programada a futuro (el destinatario todavía no la ve).
export async function cancelarEntregaProgramada(req, res) {
  if (!UUID.test(String(req.params.id))) return res.status(404).json({ error: "no_existe" });

  const { rowCount } = await pool.query(
    `delete from entregas
     where id = $1 and remitente_id = $2
       and programada_para is not null and programada_para > now()`,
    [req.params.id, req.usuario.id]
  );
  if (!rowCount) return res.status(404).json({ error: "no_existe" });
  res.status(204).end();
}

/** Registra las rutas. `auth` y `wrap` son los de index.js (wrap también protege a auth de errores de DB). */
export function montarEntregas(app, { auth, wrap }) {
  const conSesion = wrap(auth);
  app.get("/api/usuarios/buscar", conSesion, wrap(buscarUsuarios));
  app.get("/api/contactos", conSesion, wrap(listarContactos));
  app.post("/api/entregar-carta", conSesion, wrap(entregarCarta));
  app.get("/api/cartas-recibidas", conSesion, wrap(cartasRecibidas));
  app.patch("/api/entregas/:id", conSesion, wrap(actualizarEntrega));
  app.patch("/api/mis-entregas/:id", conSesion, wrap(reprogramarEntrega));
  app.delete("/api/mis-entregas/:id", conSesion, wrap(cancelarEntregaProgramada));
}
