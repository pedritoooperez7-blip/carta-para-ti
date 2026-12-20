import pg from "pg";
import fs from "node:fs/promises";

// Si DATABASE_SSL=true se usa rejectUnauthorized: false.
// Riesgo: no verifica el certificado del servidor Postgres (posible MITM en la red).
// En Railway la conexión a Postgres suele ir por red privada del proveedor; el CA
// intermedio a menudo no está en el trust store del contenedor Node.
// Si el proveedor publica un CA bundle, preferir:
//   ssl: { rejectUnauthorized: true, ca: fs.readFileSync("...") }
// No cambiar a true a ciegas: puede impedir el arranque.
export let pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false
});

// Solo para tests: permite sustituir el pool real por uno en memoria antes de
// ejecutar peticiones contra la app (ver server/test/helpers/fake-pool.js).
// Nunca se llama en producción.
export function _setPool(p) {
  pool = p;
}

export async function initDb() {
  const sql = await fs.readFile(new URL("./schema.sql", import.meta.url), "utf8");
  await pool.query(sql);
}
