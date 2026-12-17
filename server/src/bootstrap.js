import bcrypt from "bcryptjs";
import { pool } from "./db.js";

// Los cinco sobres ya están en la base. Si falta uno, se avisa y la API arranca igual.
const SOBRES = ["pareja", "familia", "amigo", "gisela", "neida"];
const WHATSAPP_PEDRO = "5352677163";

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
  }

  for (const id of SOBRES) {
    const ya = await pool.query("select id from cartas where id = $1", [id]);
    if (!ya.rows[0]) {
      console.warn(`No está el sobre "${id}". No se carga desde archivos; la API sigue arrancando.`);
      continue;
    }
    await pool.query(
      "update cartas set whatsapp = $1 where id = $2 and whatsapp is null",
      [WHATSAPP_PEDRO, id]
    );
  }
}
