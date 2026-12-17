import fs from "node:fs/promises";
import bcrypt from "bcryptjs";
import { pool } from "./db.js";

// Los cinco sobres que ya existen. Se guardan tal cual (cifrados): no hace falta su llave para migrarlos.
const SOBRES = [
  { id: "pareja", destinatario: "Verónica" },
  { id: "familia", destinatario: "Yodanki" },
  { id: "amigo", destinatario: "Amigos" },
  { id: "gisela", destinatario: "Allá (Gisela)" },
  { id: "neida", destinatario: "Neida" }
];
const WHATSAPP_PEDRO = "5352677163";
const APERTURA = "2027-01-01T05:00:00Z"; // 00:00 del 1 de enero en Cuba (UTC-5 en invierno)

export async function bootstrap() {
  const usuario = process.env.ADMIN_USER;
  const clave = process.env.ADMIN_PASSWORD;
  if (usuario && clave) {
    // Solo crea el usuario si no existe. Cambiar la contraseña después se hace desde Ajustes.
    const hash = await bcrypt.hash(clave, 12);
    await pool.query(
      "insert into usuarios (usuario, clave_hash) values ($1, $2) on conflict (usuario) do nothing",
      [usuario, hash]
    );
  }

  const { rows } = await pool.query("select id from usuarios where usuario = $1", [usuario || ""]);
  if (!rows[0]) {
    console.warn("No hay usuario administrador. Define ADMIN_USER y ADMIN_PASSWORD.");
    return;
  }
  const adminId = rows[0].id;

  for (const s of SOBRES) {
    const raw = await fs.readFile(new URL(`../seed/sellos/${s.id}.json`, import.meta.url), "utf8");
    const pack = JSON.parse(raw);
    await pool.query(
      `insert into cartas (id, usuario_id, destinatario, tipo, abre_en, sobre)
       values ($1, $2, $3, 'sobre', $4, $5) on conflict (id) do nothing`,
      [s.id, adminId, s.destinatario, APERTURA, JSON.stringify(pack)]
    );
    await pool.query(
      "update cartas set whatsapp = $1 where id = $2 and whatsapp is null",
      [WHATSAPP_PEDRO, s.id]
    );
  }
}
