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

## Entrega interna de cartas

Un usuario registrado puede enviar una de sus cartas a otro usuario (`POST /api/entregar-carta`, `GET /api/usuarios/buscar`, `GET /api/cartas-recibidas`, `PATCH /api/entregas/:id`). La carta sigue cifrada y el destinatario sigue necesitando la llave. Ver `FASE1-ENTREGAS.md`.

## Rate limiting

Los intentos de login y registro se limitan con PostgreSQL (tabla `intentos_auth`): máximo 5 intentos por clave (IP o usuario) en 15 minutos. Sobrevive a reinicios y a varias instancias. La búsqueda de usuarios (30/min) y el envío de cartas (15/hora) usan la misma tabla con límites por usuario.

## Desarrollo

```bash
# Dependencias del servidor
cd server && npm install

# Arrancar API (requiere DATABASE_URL)
npm start

# Pruebas
npm test
# o desde la raíz:
npm test
# Incluye:
#  - api-logic.test.js:        validaciones puras (packs, fechas, whatsapp) — sin red ni DB
#  - caja-crypto.test.js / caja-like.test.js: cifrar/descifrar estilo Caja — sin red ni DB
#  - api-integration.test.js:  la app de Express real, levantada en un puerto local,
#    con un pool de PostgreSQL en memoria (test/helpers/fake-pool.js) en vez de una DB
#    real. Prueba registro, login + rate limit (429 tras 5 intentos), crear carta,
#    lectura de carta cerrada vs abierta y autor vs tercero, borrar carta y borrar cuenta.

# Minificar JS del frontend (genera docs/js/*.min.js; falla si el bundle es demasiado pequeño)
npm run minify
```

El frontend estático está en `docs/`. En producción `index.html` carga `app.min.js` / `caja.min.js`; las vistas de autor y cuenta viven en módulos con carga diferida (`docs/js/modulos/{escribir,miscartas,ajustes,ayuda}.min.js`; la página pública `#/ayuda` es `ayuda.js`) y el QR de la llave en `docs/js/qr.min.js` (solo se pide al pulsar «Mostrar QR»). Inicio y carta del destinatario se quedan en `app.js` a propósito: son el camino crítico y cargarlas aparte añadiría un viaje de red extra. Tras cambiar cualquier JS fuente, ejecuta `npm run minify`, sube también los `.min.js` y **sube el `?v=`** a la vez en `index.html`, `service-worker.js` (`CACHE_NAME` y `SHELL_URLS`), `MODULOS_V` en `app.js` y la URL de `qr.min.js` en `modulos/escribir.js` (el test `frontend-integrity` avisa si no coinciden). La música tiene dos versiones: `musica.mp3` (~1,6 MB) y `musica-ligera.mp3` (~0,6 MB), que se usa en modo ahorro, `saveData` o conexión lenta. Express puede servir `docs/` directamente.

**Contraseña:** no hay recuperación por email/SMS. Si la olvidas, no podrás entrar; exporta las llaves desde Mis cartas.

**Llaves:** nunca se envían al servidor. Solo existen en el dispositivo del autor (localStorage / export) y en quien las reciba. Sin la llave el contenido cifrado es irrecuperable. El archivo de export (en Mis cartas) admite opcionalmente una **frase maestra**: si se indica, el archivo se cifra con Caja (AES-GCM + PBKDF2, la misma técnica que las cartas) y hace falta esa misma frase para importarlo; si se deja en blanco, el archivo se descarga sin proteger, como antes. La frase nunca se envía al servidor.

## Seguridad

- Cifrado en cliente: el servidor nunca ve el texto ni las fotos en claro ni las llaves.
- Contraseñas con bcrypt (coste 12).
- Sesiones con token opaco (hash SHA-256 en base de datos).
- Cabeceras con `helmet`, incluido **Content-Security-Policy** (scripts/styles/img/connect limitados a self + API).
- CORS restringido a orígenes conocidos.
- SSL a Postgres: si `DATABASE_SSL=true` se usa `rejectUnauthorized: false` (documentado en `docs/ops.md` y comentario en `db.js`); no activar verificación estricta a ciegas en Railway.

## Backup y restauración (PostgreSQL en Railway)

Sin un backup de la base de datos **no se pueden recuperar** ni las cuentas ni los paquetes cifrados de las cartas. Las llaves nunca están en el servidor: solo en el dispositivo del autor (y en quien las reciba).

### Cómo hacer backup

1. **Desde el panel de Railway** (recomendado):
   - Abre el servicio PostgreSQL → pestaña **Backups** (o **Data** / **Backups** según la UI).
   - Activa backups automáticos si están disponibles o descarga un snapshot manual.
2. **Con `pg_dump`** (desde tu máquina o un runner con acceso a la URL):
   ```bash
   # Usa la DATABASE_URL privada de Railway (Variables del servicio Postgres)
   pg_dump "$DATABASE_URL" --no-owner --format=custom -f carta-para-ti-$(date +%Y%m%d).dump
   ```
   Guarda el archivo `.dump` en un lugar seguro (fuera de Railway).

### Cómo restaurar

```bash
# Crea una base vacía o apunta a una instancia de prueba
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" carta-para-ti-YYYYMMDD.dump
```

Tras restaurar, reinicia el servicio de la API para que vuelva a aplicar el schema si hace falta (`bootstrap` / `initDb`).

Documentación adicional: ver también `docs/ops.md` si existe.

## Checklist post-deploy (smoke)

Después de desplegar o de un cambio grande, verifica:

1. **API viva**: `GET /api/health` (o el endpoint de salud que exponga el servidor) responde OK.
2. **Frontend**: carga `/` (o la URL pública del sitio) sin errores en consola; el JS `docs/js/app.js` no es un placeholder vacío (debe tener decenas de KB).
3. **Ruta de carta**: abre un enlace de prueba `#/carta/<id-existente>` (cerrada o abierta) y comprueba la pantalla de espera o el pedido de llave.
4. **Crear carta** (con sesión): el flujo completa y muestra enlace + llave.
5. **PWA**: el manifest (`assets/site.webmanifest`) usa rutas de la raíz del host de producción (no `/carta-para-ti/`).
6. **Service Worker**: se registra sin error (revisa Application → Service Workers en DevTools).

Si `app.js` quedara como archivo mínimo o vacío tras un build, el deploy debe fallar o al menos ser detectado por este checklist.
