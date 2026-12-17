# Restaurar app.js y cerrar el cambio de sobres con sesión

## Situación

- `server/src/index.js` en `main` **está bien**: `GET /api/sobres` exige `Authorization: Bearer`. Sin sesión → 401.
- `docs/js/app.js` en `main` **está incompleto/roto** (subidas truncadas). Hay que restaurarlo desde el commit bueno y luego aplicar 3 cambios mínimos del frontend.

No se tocó la base de datos. No hay migraciones.

## Paso 1 — Restaurar el frontend completo (obligatorio)

En tu máquina, en el clon del repo:

```bash
git fetch origin
git checkout main
git pull origin main
git checkout cbef391 -- docs/js/app.js
git add docs/js/app.js
git commit -m "Restore full app.js from cbef391"
git push origin main
```

Commit de referencia del archivo bueno: `cbef391fc467a8c0433b7fb748174069bdf9be51`.

Tras el push, redeploy del servicio **carta-para-ti-web** en Railway (o espera el deploy automático).

## Paso 2 — Cambios mínimos en el frontend (después del paso 1)

Archivo: `docs/js/app.js`.

### 2.1 En `api()`, al fallar la respuesta, si es 401 limpiar sesión

Busca el bloque que hace `if (!r.ok)` dentro de `api` y déjalo así:

```js
if (!r.ok) {
  if (r.status === 401) {
    localStorage.removeItem(TOKEN);
    localStorage.removeItem(USUARIO);
  }
  var e = new Error((data && data.error) || "red");
  e.status = r.status;
  throw e;
}
```

### 2.2 Al inicio de `vistaInicio()`, sin sesión ir a Entrar

```js
function vistaInicio() {
  if (!sesion()) {
    location.hash = "#/entrar";
    return Promise.resolve();
  }
  return sincronizarReloj().then(function (h) {
    return api("/api/sobres").then(function (sobres) {
```

### 2.3 Tras el `.then` de `/api/sobres`, capturar 401

Justo después del cierre del `.then` que pinta los sobres (donde se llama a `cuenta(...)`), añade:

```js
      }).catch(function (e) {
        if (e.status === 401) {
          location.hash = "#/entrar";
          return;
        }
        throw e;
      });
```

No toques:
- `GET /api/cartas/:id` ni fotos
- el enlace público `#/carta/id`
- registro, correo, ni base de datos

## Paso 3 — Despliegue

1. API (`carta-para-ti`): ya puede estar con el `index.js` de `main` (sobres con sesión).
2. Frontend (`carta-para-ti-web`): redeploy **después** de restaurar y editar `app.js`.

Ventana entre API y frontend: si el API ya exige sesión y el front viejo sigue pidiendo sobres sin token, la portada fallará hasta que suba el front nuevo. Que sea corta.

## Cómo probar

1. Sin sesión: al abrir la web solo ves Entrar (no lista de sobres).
2. Login con el admin: ves los 5 sobres como antes.
3. `#/carta/pareja` (u otro id) sigue funcionando **sin** sesión.
4. `curl` sin token a `/api/sobres` → 401.

## Prompt para otra IA

Copia y pega el bloque de la sección siguiente en otra conversación con acceso al repo.
