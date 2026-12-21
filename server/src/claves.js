/**
 * Claves públicas de usuario (Fase 2: apertura automática).
 *
 * El servidor nunca ve ni guarda ninguna clave PRIVADA: solo almacena, por usuario, la
 * clave PÚBLICA (RSA-OAEP, formato SPKI en base64url) que cada dispositivo genera con
 * WebCrypto. Sirve para que quien envía una carta pueda cifrar la LLAVE de esa carta
 * para el destinatario (ver `entregas.js`, campo `llave_cifrada`).
 *
 * Este módulo no importa Express: exporta los manejadores y `montarClaves(app, { auth, wrap })`
 * los registra, igual que `entregas.js`.
 *
 * Endpoints (todos con sesión):
 *   POST /api/usuarios/clave-publica           body: { clave_publica }   → { ok: true }
 *   GET  /api/usuarios/:usuario/clave-publica  → { clave_publica } | 404
 */
import { pool } from "./db.js";

export const MAX_CLAVE_PUBLICA = 4000; // RSA-OAEP 2048/4096 bits en SPKI+base64url caben de sobra
export const MIN_CLAVE_PUBLICA = 50;
// Base64url sin relleno: letras, dígitos, '-' y '_' (igual que el resto del cifrado del cliente).
const B64URL = /^[A-Za-z0-9_-]+$/;
// Mismo límite que las búsquedas de usuario (entregas.js): esto también permite sondear
// qué nombres existen, así que comparte ventana y tope.
export const LIMITES = { consultar: { tope: 30, segundos: 60 } };

const sinNul = (s) => String(s).replace(/\u0000/g, "");
const soloTexto = (v) => (typeof v === "string" ? sinNul(v) : "");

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
}
function demasiadas(res, { segundos }) {
  res.set("Retry-After", String(Math.min(segundos, 3600)));
  return res.status(429).json({ error: "espera" });
}

// ---------- POST /api/usuarios/clave-publica ----------
// El dispositivo sube (o reemplaza) la clave pública asociada a su par de claves local.
// Si el usuario tiene varios dispositivos, solo se guarda la última: los remitentes
// cifrarán para ese dispositivo. Los demás siguen pudiendo abrir con la llave manual.
export async function guardarClavePublica(req, res) {
  const clave = soloTexto(req.body?.clave_publica).trim();
  if (
    clave.length < MIN_CLAVE_PUBLICA ||
    clave.length > MAX_CLAVE_PUBLICA ||
    !B64URL.test(clave)
  ) {
    return res.status(400).json({ error: "clave_publica" });
  }
  await pool.query(
    "update usuarios set clave_publica = $1, clave_publica_actualizada = now() where id = $2",
    [clave, req.usuario.id]
  );
  res.json({ ok: true });
}

// ---------- GET /api/usuarios/:usuario/clave-publica ----------
// Lo llama quien va a enviar una carta, justo antes de cifrar la llave para el destinatario.
export async function obtenerClavePublica(req, res) {
  const usuario = soloTexto(req.params.usuario).trim();
  if (!usuario || usuario.length > 60) return res.status(404).json({ error: "usuario_no_encontrado" });

  const clave = `clavepub:u:${req.usuario.id}`;
  if (await superaLimite(clave, LIMITES.consultar)) return demasiadas(res, LIMITES.consultar);
  await anotar(clave);

  const { rows } = await pool.query(
    "select clave_publica from usuarios where usuario = $1",
    [usuario]
  );
  if (!rows[0]) return res.status(404).json({ error: "usuario_no_encontrado" });
  if (!rows[0].clave_publica) return res.status(404).json({ error: "sin_clave_publica" });
  res.json({ clave_publica: rows[0].clave_publica });
}

/** Registra las rutas. `auth` y `wrap` son los de index.js. */
export function montarClaves(app, { auth, wrap }) {
  const conSesion = wrap(auth);
  app.post("/api/usuarios/clave-publica", conSesion, wrap(guardarClavePublica));
  app.get("/api/usuarios/:usuario/clave-publica", conSesion, wrap(obtenerClavePublica));
}
