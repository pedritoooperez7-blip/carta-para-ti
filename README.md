# Para ti

Un espacio para escribir cartas personales, conservar recuerdos y compartirlas con las personas que importan.

Permite crear mensajes privados, añadir fotografías y elegir **cuándo** estará disponible cada carta. Cada enlace puede compartirle a su destinatario una experiencia especial sin que necesite crear una cuenta.

## Carácter del proyecto

Este proyecto es una creación personal y privada. El código, el diseño, el contenido y los recursos incluidos se presentan únicamente para mostrar su funcionamiento.

No se concede permiso para copiar, modificar, distribuir, vender ni reutilizar el proyecto o partes de él sin autorización expresa de su autor.

## Arquitectura breve

- **Frontend** (`docs/`): SPA en JavaScript vanilla. El texto y las fotos se cifran en el navegador (AES-GCM + PBKDF2) antes de enviarse.
- **API** (`server/`): Express + PostgreSQL. Solo almacena paquetes cifrados, metadatos y sesiones.
- **Despliegue**: pensado para Railway (API + Postgres) y servir el frontend desde la misma app o GitHub Pages.

## Variables de entorno (servidor)

| Variable | Descripción |
|----------|-------------|
| `DATABASE_URL` | Cadena de conexión a PostgreSQL |
| `DATABASE_SSL` | `true` si la base exige SSL |
| `ADMIN_USER` | Usuario administrador (se crea al arrancar si no existe) |
| `ADMIN_PASSWORD` | Contraseña inicial del admin |
| `FRONTEND_ORIGIN` | Orígenes extra permitidos en CORS (separados por coma) |
| `PORT` | Puerto HTTP (por defecto 3000) |

Copia `server/.env.example` como referencia. **Nunca** subas un `.env` real al repositorio.

## Fecha de apertura

Cada carta tiene su propia fecha (`abre_en`). Al crear una carta es **obligatorio** elegir fecha y hora (hora de Cuba en el formulario).

- En la página de inicio se muestra la cuenta atrás de la carta que se abre **más pronto**.
- El endpoint `GET /api/hora` devuelve la hora del servidor y, si hay sesión, la próxima fecha de apertura del usuario.

## Rate limiting

Los intentos de login y registro se limitan con PostgreSQL (tabla `intentos_auth`): máximo 5 intentos por clave (IP o usuario) en 15 minutos. Sobrevive a reinicios y a varias instancias.

## Desarrollo

```bash
# Dependencias del servidor
cd server && npm install

# Arrancar API (requiere DATABASE_URL)
npm start

# Pruebas mínimas
npm test
```

El frontend estático está en `docs/`. Puedes servirlo con cualquier servidor estático o dejar que Express lo sirva (ya está configurado).

## Seguridad

- Cifrado en cliente: el servidor nunca ve el texto ni las fotos en claro.
- Contraseñas con bcrypt (coste 12).
- Sesiones con token opaco (hash SHA-256 en base de datos).
- Cabeceras básicas con `helmet`.
- CORS restringido a orígenes conocidos.

## Backup

Haz copias periódicas de la base PostgreSQL (pg_dump o la herramienta de backups de Railway). Sin el backup de la base no se pueden recuperar las cartas cifradas ni las cuentas.
