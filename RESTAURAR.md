# Restaurar app.js y portada sin sesión

## Estado

- `docs/js/app.js` en `main` puede estar roto (placeholder). Restaura desde el commit bueno y aplica el cambio de portada.
- Commit con `app.js` completo conocido: `c13f8ba2ca83c76d7413bf45f3adece7514fa7ed`
- `server/src/index.js`: `GET /api/sobres` exige sesión (no lo reviertas).

## Un solo comando (restaurar + cambio de portada)

```bash
git fetch origin
git checkout main
git pull origin main

# 1) Restaurar app.js completo
git checkout c13f8ba2ca83c76d7413bf45f3adece7514fa7ed -- docs/js/app.js
```

## 2) Editar docs/js/app.js

Busca la función `function vistaInicio()` (está cerca del inicio del archivo, después de las funciones de sesión y del router). Dentro de ella, localiza el bloque que empieza con `if (!sesion()) {` y termina con su `return` (el que hoy llama a `sincronizarReloj()` y luego a `api("/api/sobres")`).

**Reemplaza TODO ese bloque** (desde `if (!sesion()) {` hasta su `return` inclusive) por esto:

```js
    if (!sesion()) {
      $app.innerHTML =
        '<section class="pantalla">' +
        '<h1>Crea una cuenta para enviar tus cartas</h1>' +
        '<div class="acciones">' +
        '<a class="btn" href="#/entrar">Entrar</a>' +
        '<a class="btn sec" href="#/registro">Crear una cuenta</a>' +
        '</div>' +
        '<p class="pista">¿Te enviaron una carta? No necesitas cuenta: abre el enlace que te dieron.</p>' +
        '</section>';
      return Promise.resolve();
    }
```

No toques nada más de `vistaInicio()`: el código con sesión (el `return sincronizarReloj()...`) se deja exactamente igual.

## 3) Commit y push

```bash
git add docs/js/app.js
git commit -m "Portada sin sesión: título, Entrar y Crear cuenta (sin cuenta atrás ni API)"
git push origin main
```

Redeploy **carta-para-ti-web** en Railway.

## Qué debe verse

- Sin sesión en `/`: solo el título, botones Entrar / Crear una cuenta, y el texto del enlace público. Sin cuenta atrás, sin sobres, sin datos de cuenta.
- Con sesión: igual que ahora (sobres del usuario).
- `#/carta/id`: sin cambios (cuenta atrás solo ahí).
