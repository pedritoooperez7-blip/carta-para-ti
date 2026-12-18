# Para ti

Aplicación web para escribir cartas personales, compartirlas mediante un enlace y permitir que se abran en una fecha determinada.

El proyecto incluye una interfaz progresiva en `docs/` y una API de Node.js con PostgreSQL en `server/`. Ambos se pueden publicar desde Railway bajo el mismo dominio.

## Qué ofrece

- Registro e inicio de sesión de usuarios.
- Creación de cartas con destinatario, mensaje, fecha de apertura y un número opcional de WhatsApp.
- Hasta cuatro fotos por carta.
- Vista previa antes de publicar.
- Llave generada automáticamente o escrita por el autor.
- Enlace público para destinatarios sin necesidad de crear una cuenta.
- Cuenta atrás hasta la fecha de apertura.
- Administración de las cartas propias y lista de cartas creadas.
- Panel administrativo con estadísticas de cuentas, cartas, fotos y sesiones.
- Música, caché mediante service worker y funcionamiento adaptado a teléfonos.
- Reportes e ideas enviados a WhatsApp desde la interfaz.

## Privacidad y cifrado

La carta se cifra en el navegador con AES-GCM antes de enviarla al servidor. Las fotos también se cifran por separado.

- La llave se deriva con PBKDF2-SHA256 y no se guarda en PostgreSQL.
- El texto y las fotos cifrados se almacenan en la base de datos.
- La llave puede quedar guardada localmente en el navegador del autor para permitir vistas previas.
- El enlace y la llave deben compartirse por separado.
- Antes de la fecha de apertura, un destinatario solo puede ver la pantalla de espera.

Si se pierde la llave, el servidor no puede recuperar el contenido cifrado.

## Tecnologías

- Frontend: HTML, CSS y JavaScript sin framework.
- API: Node.js 20+, Express y `bcryptjs`.
- Base de datos: PostgreSQL mediante `pg`.
- Despliegue: Railway y GitHub Pages opcional.
- Cifrado: Web Crypto API.

## Estructura

```text
docs/
  index.html             Interfaz principal y metadatos
  css/app.css            Estilos
  js/app.js              Rutas y vistas
  js/caja.js             Cifrado y descifrado
  js/config.js           URLs públicas de la web y API
  service-worker.js      Caché PWA
  assets/                Iconos, fuentes, imagen social y música

server/
  src/index.js           API Express y rutas
  src/db.js              Conexión PostgreSQL
  src/schema.sql         Esquema de la base de datos
  src/bootstrap.js       Comprobación de administrador y sobres iniciales
  .env.example           Variables de entorno de referencia
```

## Configuración local

Necesitas Node.js 20 o superior y una base PostgreSQL.

1. Instala las dependencias del servidor:

   ```bash
   npm --prefix server install
   ```

2. Crea un archivo de entorno para el proceso del servidor a partir de `server/.env.example`.
3. Configura `DATABASE_URL`, `DATABASE_SSL`, `ADMIN_USER`, `ADMIN_PASSWORD` y, si corresponde, `FRONTEND_ORIGIN`.
4. Inicia la API:

   ```bash
   npm start
   ```

La API escucha en `PORT` o en el puerto `3000` por defecto e incluye los archivos estáticos de `docs/`.

## Variables de entorno

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | URL de conexión PostgreSQL. |
| `DATABASE_SSL` | Usa `true` para activar SSL con certificados Railway. |
| `ADMIN_USER` | Usuario que tendrá acceso al panel administrativo. |
| `ADMIN_PASSWORD` | Contraseña inicial del administrador; solo se usa al crear la cuenta. |
| `FRONTEND_ORIGIN` | Origen adicional permitido por CORS, separado por comas si hay varios. |
| `PORT` | Puerto opcional del servicio. Railway lo define automáticamente. |

No publiques contraseñas ni valores reales en el repositorio.

## Despliegue en Railway

El `package.json` de la raíz prepara las dependencias del servidor y arranca `server/src/index.js`:

```json
{
  "scripts": {
    "build": "npm --prefix server install --omit=dev",
    "start": "npm --prefix server start"
  }
}
```

Configura el directorio raíz del servicio como la raíz del repositorio y proporciona las variables de entorno necesarias.

La API también sirve la interfaz estática de `docs/`, por lo que el despliegue puede atender páginas y endpoints desde un mismo dominio.
