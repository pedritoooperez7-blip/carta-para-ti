import express from "express";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import helmet from "helmet";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pool, initDb } from "./db.js";
import { bootstrap } from "./bootstrap.js";
import { montarEntregas } from "./entregas.js";
import { montarClaves } from "./claves.js";

const app = express();
const PORT = process.env.PORT || 3000;
const ORIGENES = new Set([
  "https://pedritoooperez7-blip.github.io",
  "https://carta-para-ti-web-production.up.railway.app",
  ...(process.env.FRONTEND_ORIGIN || "").split(",")
].map((origen) => origen.trim()).filter(Boolean));
const DURACION_SESION = "30 days";
const MAX_FOTOS = 4;

app.disable("x-powered-by");
// Railway pone un solo proxy delante. Con 1, req.ip es la del cliente, no la del proxy.
app.set("trust proxy", 1);

// CSP: scripts/styles/img/connect limitados a self + API de producción.
// connect-src incluye el origen de la API y 'self' (SPA puede llamar relative o absolute).
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      "default-src": ["'self'"],
      "script-src": ["'self'"],
      "style-src": ["'self'", "'unsafe-inline'"], // estilos inline mínimos del SPA
      "img-src": ["'self'", "data:", "blob:"],
      "media-src": ["'self'", "blob:"],
      "font-src": ["'self'"],
      "connect-src": [
        "'self'",
        "https://carta-para-ti-production.up.railway.app",
        "https://carta-para-ti-web-production.up.railway.app"
      ],
      "worker-src": ["'self'"],
      "manifest-src": ["'self'"],
      "object-src": ["'none'"],
      "base-uri": ["'self'"],
      "form-action": ["'self'"],
      "frame-ancestors": ["'none'"]
    }
  },
  crossOriginEmbedderPolicy: false
}));

app.use(express.json({ limit: "8mb" }));

// CORS: solo las webs públicas permitidas. No usa cookies: el token va en Authorization.
app.use((req, res, next) => {
  const origen = req.get("Origin");
  if (origen && ORIGENES.has(origen)) {
    res.setHeader("Access-Control-Allow-Origin", origen);
    res.vary("Origin");
  }
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

function usuarioAdmin() {
  return String(process.env.ADMIN_USER || "").trim();
}
function esAdmin(usuario) {
  const admin = usuarioAdmin();
  return admin.length > 0 && String(usuario || "").trim() === admin;
}
const hash = (t) => crypto.createHash("sha256").update(t).digest("hex");
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const ID_VALIDO = /^[A-Za-z0-9_-]{1,40}$/;
const B64URL = /^[A-Za-z0-9_-]+$/;

function esPack(p) {
  return p && typeof p === "object" &&
    typeof p.s === "string" && p.s.length === 22 && B64URL.test(p.s) &&
    typeof p.i === "string" && p.i.length === 16 && B64URL.test(p.i) &&
    typeof p.c === "string" && p.c.length >= 22 && p.c.length <= 3000000 && B64URL.test(p.c);
}

async function auth(req, res, next) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || "");
  if (!m) return res.status(401).json({ error: "no_sesion" });
  const { rows } = await pool.query(
    `select u.id, u.usuario from sesiones s join usuarios u on u.id = s.usuario_id
     where s.hash = $1 and s.expira > now()`,
    [hash(m[1])]
  );
  if (!rows[0]) return res.status(401).json({ error: "no_sesion" });
  req.usuario = rows[0];
  req.token = m[1];
  next();
}

// Devuelve el id de usuario de la sesión si hay token válido; si no, null (no rechaza).
async function usuarioOpcional(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || "");
  if (!m) return null;
  const { rows } = await pool.query(
    "select usuario_id from sesiones where hash = $1 and expira > now()",
    [hash(m[1])]
  );
  return rows[0] ? rows[0].usuario_id : null;
}

// Rate-limiting persistente con PostgreSQL (sobrevive reinicios y varias instancias)
const TOPE_INTENTOS = 5;

async function limitado(clave) {
  const { rows } = await pool.query(
    `select count(*)::int as n from intentos_auth
     where clave = $1 and creado > now() - interval '15 minutes'`,
    [clave]
  );
  return rows[0].n >= TOPE_INTENTOS;
}

async function anotar(clave) {
  await pool.query("insert into intentos_auth (clave) values ($1)", [clave]);
  if (Math.random() < 0.05) {
    await pool.query("delete from intentos_auth where creado < now() - interval '1 day'");
  }
}

// ---------- Públicas ----------

app.get("/api/health", (req, res) => res.json({ ok: true }));

// Devuelve la hora del servidor y, si hay sesión, la fecha de apertura más cercana del usuario
app.get("/api/hora", wrap(async (req, res) => {
  const ahora = new Date().toISOString();
  const uid = await usuarioOpcional(req);
  let abre_en = null;
  if (uid) {
    const { rows } = await pool.query(
      `select min(abre_en) as proxima from cartas
       where usuario_id = $1 and abre_en > now()`,
      [uid]
    );
    if (rows[0]?.proxima) abre_en = rows[0].proxima;
  }
  res.json({ ahora, abre_en });
}));

app.get("/api/sobres", auth, wrap(async (req, res) => {
  const { rows } = await pool.query(
    "select id, destinatario, abre_en from cartas where usuario_id = $1 order by creado desc",
    [req.usuario.id]
  );
  res.json(rows.map((r) => ({ id: r.id, destinatario: r.destinatario, abre_en: r.abre_en,
    abierta: Date.now() >= new Date(r.abre_en).getTime() })));
}));

app.get("/api/cartas/:id", wrap(async (req, res) => {
  if (!ID_VALIDO.test(req.params.id)) return res.status(404).json({ error: "no_existe" });
  const { rows } = await pool.query(
    `select c.id, c.usuario_id, c.destinatario, c.abre_en, c.sobre, c.whatsapp, c.respuesta_a, u.usuario,
            (select count(*)::int from fotos f where f.carta_id = c.id) as fotos
     from cartas c
     join usuarios u on u.id = c.usuario_id
     where c.id = $1`,
    [req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: "no_existe" });
  const c = rows[0];
  const abierta = Date.now() >= new Date(c.abre_en).getTime();
  const inicial = Array.from(String(c.usuario || "").trim())[0] || "";
  const base = { id: c.id, destinatario: c.destinatario, abre_en: c.abre_en, abierta, inicial: inicial.toLocaleUpperCase("es"), autor: c.usuario || "", respuesta_a: c.respuesta_a || null };
  // El contenido solo sale cuando la carta ya se puede abrir, o si quien pide es su autor
  // (el texto y las fotos siguen cifrados: solo se leen con la llave).
  const uid = await usuarioOpcional(req);
  const propia = !!uid && uid === c.usuario_id;
  if (!abierta && !propia) return res.json(base);
  res.json({ ...base, propia, sobre: c.sobre, fotos: c.fotos, whatsapp: c.whatsapp || null });
}));

app.get("/api/cartas/:id/fotos/:n", wrap(async (req, res) => {
  if (!ID_VALIDO.test(req.params.id)) return res.status(404).json({ error: "no_existe" });
  const n = Number(req.params.n);
  if (!Number.isInteger(n) || n < 0 || n >= MAX_FOTOS) return res.status(404).json({ error: "no_existe" });
  const { rows } = await pool.query(
    `select c.abre_en, c.usuario_id, f.pack from cartas c join fotos f on f.carta_id = c.id
     where c.id = $1 and f.n = $2`,
    [req.params.id, n]
  );
  if (!rows[0]) return res.status(404).json({ error: "no_existe" });
  if (Date.now() < new Date(rows[0].abre_en).getTime()) {
    const uid = await usuarioOpcional(req);
    if (!uid || uid !== rows[0].usuario_id) return res.status(403).json({ error: "cerrada" });
  }
  res.json(rows[0].pack);
}));

app.post("/api/login", wrap(async (req, res) => {
  const usuario = String(req.body?.usuario || "").trim().slice(0, 60);
  const clave = String(req.body?.clave || "").slice(0, 200);
  const claves = [`login:ip:${req.ip}`];
  if (usuario) claves.push(`login:user:${usuario}`);
  if (await Promise.all(claves.map(limitado)).then(r => r.some(Boolean))) return res.status(429).json({ error: "espera" });

  const { rows } = await pool.query("select id, usuario, clave_hash from usuarios where usuario = $1", [usuario]);
  const ok = rows[0] && (await bcrypt.compare(clave, rows[0].clave_hash));
  if (!ok) {
    // Solo se guarda la hora del intento fallido: ni usuario, ni IP, ni contraseña.
    await pool.query("insert into intentos_login default values");
    await Promise.all(claves.map(anotar));
    return res.status(401).json({ error: "datos" });
  }
  const token = crypto.randomBytes(32).toString("base64url");
  await pool.query(
    `insert into sesiones (hash, usuario_id, expira) values ($1, $2, now() + interval '${DURACION_SESION}')`,
    [hash(token), rows[0].id]
  );
  res.json({ token, usuario: rows[0].usuario, admin: esAdmin(rows[0].usuario) });
}));

app.post("/api/registro", wrap(async (req, res) => {
  const usuario = String(req.body?.usuario || "").trim();
  const clave = String(req.body?.clave || "");
  if (!usuario || usuario.length > 60) return res.status(400).json({ error: "usuario" });
  if (clave.length < 8 || clave.length > 200) return res.status(400).json({ error: "corta" });

  const claves = [`reg:ip:${req.ip}`, `reg:user:${usuario}`];
  if (await Promise.all(claves.map(limitado)).then(r => r.some(Boolean))) return res.status(429).json({ error: "espera" });
  await Promise.all(claves.map(anotar));

  const claveHash = await bcrypt.hash(clave, 12);
  try {
    const { rows } = await pool.query(
      "insert into usuarios (usuario, clave_hash) values ($1, $2) returning id, usuario",
      [usuario, claveHash]
    );
    const token = crypto.randomBytes(32).toString("base64url");
    await pool.query(
      `insert into sesiones (hash, usuario_id, expira) values ($1, $2, now() + interval '${DURACION_SESION}')`,
      [hash(token), rows[0].id]
    );
    res.status(201).json({ token, usuario: rows[0].usuario, admin: esAdmin(rows[0].usuario) });
  } catch (e) {
    if (e.code === "23505") return res.status(400).json({ error: "no_disponible" });
    throw e;
  }
}));

// ---------- Con sesión ----------

app.post("/api/logout", auth, wrap(async (req, res) => {
  await pool.query("delete from sesiones where hash = $1", [hash(req.token)]);
  res.json({ ok: true });
}));

app.post("/api/clave", auth, wrap(async (req, res) => {
  const actual = String(req.body?.actual || "").slice(0, 200);
  const nueva = String(req.body?.nueva || "");
  if (nueva.length < 10 || nueva.length > 200) return res.status(400).json({ error: "corta" });
  const { rows } = await pool.query("select clave_hash from usuarios where id = $1", [req.usuario.id]);
  if (!(await bcrypt.compare(actual, rows[0].clave_hash))) return res.status(401).json({ error: "datos" });
  const nuevoHash = await bcrypt.hash(nueva, 12);
  await pool.query("update usuarios set clave_hash = $1 where id = $2", [nuevoHash, req.usuario.id]);
  // Cierra el resto de sesiones y entrega un token nuevo a este dispositivo.
  await pool.query("delete from sesiones where usuario_id = $1", [req.usuario.id]);
  const token = crypto.randomBytes(32).toString("base64url");
  await pool.query(
    `insert into sesiones (hash, usuario_id, expira) values ($1, $2, now() + interval '${DURACION_SESION}')`,
    [hash(token), req.usuario.id]
  );
  res.json({ token });
}));

app.get("/api/yo", auth, wrap(async (req, res) => {
  res.json({ usuario: req.usuario.usuario, admin: esAdmin(req.usuario.usuario) });
}));

app.get("/api/mis-cartas", auth, wrap(async (req, res) => {
  // Fase 5: incluye entregas internas aún programadas (futuras) para mostrarlas en Mis cartas.
  const { rows } = await pool.query(
    `select c.id, c.destinatario, c.abre_en, c.tipo, c.creado, c.respuesta_a,
            coalesce((
              select json_agg(json_build_object(
                'id', e.id,
                'usuario', u.usuario,
                'programada_para', e.programada_para,
                'estado', e.estado
              ) order by e.programada_para)
              from entregas e
              join usuarios u on u.id = e.destinatario_id
              where e.carta_id = c.id
                and e.remitente_id = $1
                and e.programada_para is not null
                and e.programada_para > now()
            ), '[]'::json) as programadas
     from cartas c
     where c.usuario_id = $1
     order by c.creado desc`,
    [req.usuario.id]
  );
  res.json(rows.map((r) => ({
    id: r.id,
    destinatario: r.destinatario,
    abre_en: r.abre_en,
    tipo: r.tipo,
    creado: r.creado,
    respuesta_a: r.respuesta_a,
    programadas: Array.isArray(r.programadas) ? r.programadas : (r.programadas ? JSON.parse(r.programadas) : [])
  })));
}));

app.get("/api/panel", auth, wrap(async (req, res) => {
  if (!esAdmin(req.usuario.usuario)) return res.status(403).json({ error: "prohibido" });
  const c = (await pool.query(
    `select count(*)::int as total,
            count(*) filter (where tipo = 'sobre')::int as sobres,
            count(*) filter (where tipo = 'libre')::int as libres,
            count(*) filter (where creado >= date_trunc('day', now() at time zone 'America/Havana') at time zone 'America/Havana')::int as hoy,
            count(*) filter (where creado >= now() - interval '7 days')::int as semana,
            count(*) filter (where abre_en <= now())::int as abiertas,
            count(*) filter (where abre_en > now())::int as pendientes
     from cartas`
  )).rows[0];
  const fotos = (await pool.query("select count(*)::int as n from fotos")).rows[0].n;
  const e = (await pool.query("select pg_database_size(current_database())::bigint as bytes")).rows[0];
  const s = (await pool.query(
    `select (select count(*)::int from intentos_login where creado >= now() - interval '24 hours') as fallidos,
            (select count(*)::int from sesiones where expira > now()) as activas`
  )).rows[0];
  const LIMITE_BYTES = 500 * 1024 * 1024;
  const bytes = Number(e.bytes);
  res.json({
    cartas: { total: c.total, sobres: c.sobres, libres: c.libres, fotos, creadasHoy: c.hoy, creadasSemana: c.semana },
    aperturas: { abiertas: c.abiertas, pendientes: c.pendientes },
    espacio: { bytesBase: bytes, limiteVolumenMB: 500, porcentajeVolumen: Number((bytes / LIMITE_BYTES * 100).toFixed(1)) },
    seguridad: { intentosFallidos24h: s.fallidos, sesionesActivas: s.activas },
    generado: new Date().toISOString()
  });
}));

app.get("/api/panel/usuarios", auth, wrap(async (req, res) => {
  if (!esAdmin(req.usuario.usuario)) return res.status(403).json({ error: "prohibido" });
  const { rows } = await pool.query(
    `select u.usuario, u.creado,
            exists (select 1 from sesiones s where s.usuario_id = u.id and s.expira > now()) as activo
     from usuarios u
     order by u.creado desc`
  );
  res.json(rows);
}));

app.post("/api/cartas", auth, wrap(async (req, res) => {
  const destinatario = String(req.body?.destinatario || "").trim();
  if (!destinatario || destinatario.length > 60) return res.status(400).json({ error: "destinatario" });
  if (!esPack(req.body?.sobre)) return res.status(400).json({ error: "sobre" });
  const fotos = Array.isArray(req.body?.fotos) ? req.body.fotos : [];
  if (fotos.length > MAX_FOTOS || !fotos.every(esPack)) return res.status(400).json({ error: "fotos" });
  const whatsappRaw = String(req.body?.whatsapp || "").replace(/\D/g, "");
  if (whatsappRaw && (whatsappRaw.length < 8 || whatsappRaw.length > 15)) return res.status(400).json({ error: "whatsapp" });
  if (!req.body?.abre_en) return res.status(400).json({ error: "fecha" });
  const abreEn = new Date(req.body.abre_en);
  if (Number.isNaN(abreEn.getTime())) return res.status(400).json({ error: "fecha" });

  // Responder cartas (Fase 3): opcional. Si viene, debe ser el id de una carta que a ESTE
  // usuario le hayan entregado (nunca una carta ajena al azar ni una propia).
  let respuestaA = null;
  if (req.body?.respuesta_a != null && req.body.respuesta_a !== "") {
    const ra = String(req.body.respuesta_a);
    if (!ID_VALIDO.test(ra)) return res.status(400).json({ error: "respuesta_a" });
    const recibida = await pool.query(
      "select 1 from entregas where carta_id = $1 and destinatario_id = $2",
      [ra, req.usuario.id]
    );
    if (!recibida.rows[0]) return res.status(400).json({ error: "respuesta_a" });
    respuestaA = ra;
  }

  const id = crypto.randomBytes(9).toString("base64url");

  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into cartas (id, usuario_id, destinatario, tipo, abre_en, sobre, whatsapp, respuesta_a)
       values ($1, $2, $3, 'sobre', $4, $5, $6, $7)`,
      [id, req.usuario.id, destinatario, abreEn, JSON.stringify(req.body.sobre), whatsappRaw || null, respuestaA]
    );
    for (let n = 0; n < fotos.length; n++) {
      await client.query("insert into fotos (carta_id, n, pack) values ($1, $2, $3)", [id, n, JSON.stringify(fotos[n])]);
    }
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
  res.status(201).json({ id });
}));

// Entrega interna de cartas entre usuarios (Fase 1): buscar, entregar, bandeja, estado.
montarEntregas(app, { auth, wrap });
montarClaves(app, { auth, wrap });

app.delete("/api/cuenta", auth, wrap(async (req, res) => {
  // Borra la cuenta y, por CASCADE, sesiones, cartas y fotos asociadas.
  // Los paquetes cifrados dejan de existir; las llaves nunca estuvieron en el servidor.
  const r = await pool.query("delete from usuarios where id = $1", [req.usuario.id]);
  if (r.rowCount === 0) return res.status(404).json({ error: "no_existe" });
  res.json({ ok: true });
}));

app.delete("/api/cartas/:id", auth, wrap(async (req, res) => {
  if (!ID_VALIDO.test(req.params.id)) return res.status(404).json({ error: "no_existe" });
  // Solo cartas propias.
  const r = await pool.query(
    "delete from cartas where id = $1 and usuario_id = $2",
    [req.params.id, req.usuario.id]
  );
  if (r.rowCount === 0) return res.status(404).json({ error: "no_existe" });
  res.json({ ok: true });
}));

app.use(express.static(fileURLToPath(new URL("../../docs/", import.meta.url)), {
  setHeaders(res, filePath) {
    const archivo = filePath.replace(/\\/g, "/");
    if (archivo.endsWith("/index.html") || archivo.endsWith("/service-worker.js")) {
      res.setHeader("Cache-Control", "no-cache");
      return;
    }
    if (archivo.endsWith(".mp3")) {
      res.setHeader("Cache-Control", "public, max-age=604800");
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  }
}));

// ---------- Errores ----------

app.use((err, req, res, next) => {
  if (err.type === "entity.too.large") return res.status(413).json({ error: "grande" });
  console.error(err);
  res.status(500).json({ error: "interno" });
});

async function main() {
  await initDb();
  await bootstrap();
  app.listen(PORT, () => console.log(`API lista en el puerto ${PORT}`));
}

// Solo arranca el servidor (y toca la base de datos real) cuando este archivo
// se ejecuta directamente (`node src/index.js` / `npm start`). Los tests de
// integración importan `app` con un pool en memoria y nunca llegan aquí.
const esPuntoDeEntrada = (() => {
  try {
    return process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
  } catch {
    return false;
  }
})();
if (esPuntoDeEntrada) {
  main().catch((e) => { console.error(e); process.exit(1); });
}

export { app };
