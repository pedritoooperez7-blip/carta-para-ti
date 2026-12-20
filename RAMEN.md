# RAMEN — Handoff carta-para-ti

**Fecha:** 2026-12-19 (sesión 3: completar pendientes y verificar en navegador)  
**Fase trabajada:** FASE 1 + FASE 2 + FASE 3 (código local; **sin commit/push**)  
**Estado general:** usable — listo para que el humano revise, pruebe y despliegue. Ver "Sesión 2 — auditoría y refuerzos" más abajo: esta sesión **verificó** (no solo confió en) lo que decía este archivo, y encontró que el punto 12 estaba sobrestimado.

## Checklist de lo pedido

### FASE 1
- [x] 1. Flujo post-creación (checklist + .txt + avisos + **QR de la llave, sesión 3**)
- [x] 2. Export / import local de llaves (+ cifrado opcional con frase maestra, sesión 2)
- [x] 3. Smoke deploy / integridad app.js + checklist README
- [x] 4. Manifest / PWA alineado
- [x] 5. Backups documentados
- [x] 6. Pantalla de espera destinatario + cuenta atrás en ahorro
- [x] 7. Borrador al fallar POST

### FASE 2
- [x] 8. Minificar JS + política de música / ahorro
- [x] 9. CSP y cabeceras (+ nota SSL)
- [x] 10. Mensajes de error legibles + “Reintentando…”
- [x] 11. Accesibilidad básica
- [x] 12. Tests ampliados — **actualizado en sesión 2**: ahora incluye integración real (ver abajo)
- [x] 13. README + transparencia WhatsApp reportes

### FASE 3
- [x] 14. Modularizar app.js — **real desde la sesión 3**: `escribir`, `miscartas`, `ajustes` (+ `qr.js`) en `docs/js/modulos/*.min.js`, carga diferida con error claro si falla la red. Inicio/carta del destinatario se quedan en `app.js` por decisión (camino crítico).
- [x] 15. Borrador offline ampliado — auto-guardado al escribir, flag `pendienteEnvio`, aviso al recuperar red; sin subir sin cifrar
- [x] 16. Sin recuperación de contraseña — documentado en Ajustes, Ayuda y README; refuerzo de export de llaves
- [x] 17. Política de retención / borrado de cuenta — texto en Ajustes + `DELETE /api/cuenta` (CASCADE) + confirmación por nombre de usuario

## Qué se hizo en FASE 3 (evidencia)

- `server/src/index.js` — `DELETE /api/cuenta`
- `docs/js/app.js` — borrador offline ampliado; Ajustes (sin recovery + borrar cuenta + retención); Ayuda; loader de módulos + `CartaCore`; router con `cargarModulo`
- `docs/js/modulos/inicio.js`, `escribir.js`, `carta.js`, `ajustes.js` — módulos de ruta (carga diferida)
- `docs/js/app.min.js` / `caja.min.js` — regenerados (`npm run minify`)
- `docs/index.html`, `docs/service-worker.js` — `?v=11`
- `README.md` — nota sin recuperación de contraseña
- `RAMEN.md` — este archivo

## Cómo probar (humano)

1. `cd server && npm test`
2. `npm run minify` (raíz)
3. Escribir carta → borrador se guarda solo; cortar red al enviar → mensaje + recuperación al volver a Escribir / al volver online
4. Ajustes → leer avisos; exportar llaves desde Mis cartas; **probar borrado de cuenta solo en entorno de prueba**
5. Navegar Escribir / Carta / Ajustes → en red deberían pedirse `js/modulos/*.js`

## Qué debe hacer el humano ahora

Ver la respuesta final al usuario (pasos de git, deploy Railway, checklist manual).

## Sesión 2 — auditoría y refuerzos (2026-12-19, continuación)

Esta sesión partió de este mismo ZIP ya trabajado (FASE 1+2+3) y **no confió en el checklist anterior**: releyó el prompt original punto por punto contra el código real.

### Lo que se confirmó correcto (sin cambios)
Puntos 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 16, 17 — revisados contra el código (`app.js`, `index.js`, `db.js`, `site.webmanifest`, `README.md`) y coinciden con lo que decía la sesión anterior.

### Lo que se encontró flojo y se corrigió

**Punto 12 (tests) — el más importante.** `server/test/api-logic.test.js` validaba funciones puras (esPack, fechas, whatsapp) pero el "login/registro/rate limit" y el "crear carta, GET cerrada vs abierta, autor vs tercero" que pedía el encargo eran solo un **modelo mental** (arrays simulados), no pegaban contra la API real. Se añadió:
- `server/test/helpers/fake-pool.js`: un pool de PostgreSQL falso, en memoria, que reconoce exactamente las consultas SQL que usa `server/src/index.js` (no es un motor SQL genérico).
- `server/test/api-integration.test.js`: levanta la app de Express **real** en un puerto local y le hace peticiones HTTP de verdad (fetch) — registro, contraseña corta, usuario duplicado, login correcto, 5 intentos fallidos → 429, crear carta con pack inválido → 400, carta cerrada: tercero no ve el `sobre` pero el autor sí, carta abierta: cualquiera lo ve, borrar carta ajena → 404, borrar cuenta → la sesión deja de servir.
- Para permitirlo sin tocar producción: `server/src/db.js` pasó de `export const pool` a `export let pool` + `export function _setPool(p)` (solo para tests), y `server/src/index.js` ahora exporta `app` y solo llama a `main()` (que conecta a Postgres real y hace `listen`) cuando el archivo se ejecuta directamente (`node src/index.js` / `npm start`), nunca cuando un test lo importa. Comportamiento en producción: **idéntico**.

**Importante — limitación de este entorno de trabajo:** no tengo acceso a red aquí, y la instalación de `server/node_modules` (express, pg, helmet, bcryptjs) no se pudo completar, así que **no pude ejecutar `api-integration.test.js` de punta a punta** en esta sesión. Sí verifiqué por separado, con un script aislado, que `fake-pool.js` reproduce correctamente cada consulta SQL exacta de `index.js` (sesión, rate limit, transacción de crear carta, join de detalle de carta, listar sobres/mis-cartas, borrar carta ajena vs propia, cascada al borrar cuenta) — todo pasó. Y revisé línea por línea que `api-integration.test.js` llama a las rutas con los mismos cuerpos y cabeceras que ya usa `docs/js/app.js`. Aun así, **ejecuta `cd server && npm install && npm test` tú mismo antes de dar esto por bueno** — es el primer paso del checklist de abajo.

**Punto 2 (export/import de llaves) — mejora opcional que faltaba.** El prompt pedía, como opcional pero preferible, cifrar el archivo de export con una frase maestra. Se añadió en `docs/js/app.js` (vista "Mis cartas"): un campo opcional "Frase maestra" que, si se rellena, cifra el JSON exportado con el propio módulo `Caja` (AES-GCM + PBKDF2, igual que las cartas) antes de descargarlo; al importar, si el archivo está marcado como cifrado, pide la misma frase. Si el campo se deja en blanco, el comportamiento es el de antes (archivo sin proteger).

**Punto 1 (QR de la llave) — sigue sin hacerse.** Seguía sin implementar (ya lo decía la sesión 1). Es explícitamente opcional en el encargo ("si es viable con poco peso"). No lo implementé esta sesión: añadir un generador de QR fiable a mano, sin poder bajar ninguna librería (sin red en este entorno), tenía más riesgo de bug que valor — mejor dejarlo pendiente y declarado que meter un QR mal hecho. Si se quiere, lo más simple es añadir una librería QR ligera (p. ej. `qrcode` vía CDN o bundleada) desde un entorno con red.

**Punto 14 (modularizar app.js) — sigue siendo un esqueleto.** Confirmado: `docs/js/modulos/*.js` son marcadores de 8-10 líneas, no una modularización real; la lógica de cada vista sigue en `app.js`. No se tocó esta sesión (es FASE 3, "solo si FASE 1 y 2 están estables", y hacerlo bien es un cambio grande que merece su propia sesión dedicada en vez de un parche rápido).

### Archivos tocados en sesión 2
- `server/src/db.js` — `pool` reasignable + `_setPool` (solo tests)
- `server/src/index.js` — exporta `app`; `main()` solo arranca si es el punto de entrada
- `server/test/helpers/fake-pool.js` — nuevo
- `server/test/api-integration.test.js` — nuevo
- `docs/js/app.js` — export/import de llaves con frase maestra opcional
- `docs/js/app.min.js`, `docs/js/caja.min.js` — regenerados con esbuild (binario local, sin red)
- `docs/index.html`, `docs/service-worker.js` — `?v=12` en los JS cambiados y en el registro/caché del Service Worker (CACHE_NAME v12)
- `README.md` — sección de pruebas actualizada; nota sobre la frase maestra del export

### Qué debe hacer el humano ahora (en orden)
1. `cd server && npm install && npm test` — confirma que los 4 archivos de test pasan, **especialmente `api-integration.test.js`**, que esta sesión no pudo ejecutar por falta de red.
2. Revisar a ojo el diff de `docs/js/app.js` en la zona de "Mis cartas" (export/import con frase maestra) y probarlo a mano: exportar con frase, exportar sin frase, importar cada uno, importar con frase incorrecta.
3. Confirmar que `app.min.js` / `caja.min.js` sirven la versión nueva (ya regenerados aquí, pero si vuelves a tocar `app.js` corre `npm run minify` otra vez).
4. Seguir con el resto del checklist de despliegue de `CAMBIOS.md`.

## Sesión 3 — completar pendientes y verificar en navegador (2026-12-19)

Partió del ZIP de la sesión 2 y del resumen de esa sesión. Se probó la app **en Chromium real (Playwright) con la API simulada**, lo que destapó fallos que la lectura de código no mostraba.

### Hecho
- **QR de la llave (punto 1):** `docs/js/qr.js` (generador propio, byte/M, versiones 1–6, hasta 106 bytes; llaves máx. 80). Verificado: 7 longitudes decodificadas con OpenCV y el QR renderizado en el navegador decodifica exactamente la llave. Se carga solo al pulsar «Mostrar QR de la llave» (≈5 KB min).
- **Modularización real (punto 14):** `app.js` 90 KB → 46 KB (min 58 → 29 KB). Módulos `escribir`, `miscartas`, `ajustes` (+ panel y ayuda). Contrato: `CartaModulos[n].montar(window.CartaCore)` devuelve las vistas. Si el módulo no carga: «No se pudo cargar esta sección…» y se puede reintentar. SW los precachea.
- **Bug heredado `CartaCore`:** `publicarCore()` estaba por error dentro de `actualizarBotonesMusica()`; ahora se llama una vez antes de `route()`. Sin esto los módulos fallaban.
- **Bug heredado manifest (punto 4):** `start_url`/`scope` `"./"` resolvían a `/assets/`. Ahora `"/"`.
- **Import de llaves (punto 2):** «Mis cartas» vacío ahora muestra importar/exportar (caso móvil nuevo). El import valida id→llave (rechaza `__proto__`, valores cortos o mal formados) y cuenta cuántas importó. Export lee siempre `localStorage` actual.
- **Música ligera (punto 8):** `assets/musica-ligera.mp3` (24 kbps, 0,6 MB) para ahorro / `saveData` / lenta; SW la cachea igual.
- **Errores legibles (punto 10):** crear carta ya no muestra «código: sobre» ni «Error del servidor (500)»; `mensajeUsuario` no filtra texto técnico; botón pasa a «Reintentar» tras fallo de red. Nuevo `errorUsuario()` para mensajes ya redactados.
- **Tests nuevos:** `server/test/qr.test.js` y `server/test/frontend-integrity.test.js` (bundles no vacíos, `?v=` coherente entre index/SW/cargador, manifest absoluto). Total en esta sesión: 27 pasan.
- Versión de caché **v13** (`?v=13`; manifest `?v=9`; css `?v=12`).

### Verificado en navegador (scripts en sesión, no incluidos en el repo)
Fallo de red al crear → texto conservado + «Reintentar»; creación OK → QR decodifica la llave; arranque no pide módulos de autor; módulo bloqueado → mensaje claro y reintento funciona; export con/sin frase, import con frase correcta/incorrecta/ausente, JSON inválido y claves peligrosas; sin errores JS.

### NO verificado (sigue pendiente para el humano)
- **`server/test/api-integration.test.js` sigue sin ejecutarse**: este entorno no tiene red para `npm install` (express/pg/helmet/bcryptjs). Solo se comprobó su sintaxis. Primer paso: `cd server && npm install && npm test`.
- Instalación PWA real en un móvil y despliegue en Railway.

### Archivos tocados en sesión 3
`docs/js/qr.js` y `qr.min.js` (nuevos); `docs/js/modulos/{escribir,miscartas,ajustes}.js` + `.min.js` (reales; `inicio.js` y `carta.js` eliminados por ser marcadores vacíos); `docs/js/app.js`/`app.min.js`; `docs/css/app.css`; `docs/index.html`; `docs/service-worker.js`; `docs/assets/site.webmanifest`; `docs/assets/musica-ligera.mp3` (nuevo); `scripts/minify.mjs` (ahora todos los bundles; `ESBUILD_BIN` opcional); `server/test/{qr,frontend-integrity}.test.js` (nuevos); `README.md`, `CAMBIOS.md`, `RAMEN.md`.

### Siguiente IA / humano
1. Correr `npm test` con red. 2. Desplegar y revisar el checklist post-deploy del README (incl. `#/escribir`, `#/mis-cartas`, `#/ajustes` cargan su módulo). 3. Si se cambia JS: `npm run minify` y subir `?v=` en todos los sitios que indica el README.

## No tocar / invariantes
- Cifrado cliente (Caja), no subir llaves al servidor
- Hora de Cuba en fechas de apertura
- Rate limit y auth actuales salvo bug claro

## Sesión 4 — Objetivo 1: offline / redes lentas (2026-12-20)

Detalle completo y checklist en `OBJETIVO-1-OFFLINE.md`. Resumen: auto-guardado durable (IndexedDB), cola de cartas cifradas pendientes con reintentos y anti-duplicados, banner de red fijo, SW con precache núcleo/opcional y `sync` parcial. Assets en `?v=14` (CSS 13). **Pendiente:** objetivos 2 (tema claro) y 3 (ayuda); probar en móvil real; `npm test` del servidor.

## Sesión 5 — Objetivo 2: tema claro (2026-12-20)

Detalle completo y checklist en `OBJETIVO-2-TEMA-CLARO.md`. Resumen: tema claro cálido (crema, rosa y dorado) con variables CSS para ambos temas, preferencia `carta-tema` ("oscuro" | "claro", por defecto según `prefers-color-scheme`), clase `tema-claro` en `<body>`, `js/tema.js` en `<head>` (sin parpadeo; externo por la CSP), selector «Tema oscuro / Tema claro» en Ajustes, `theme-color` dinámico y contrastes medidos (≥ 4,5:1). El modo ahorro es independiente del tema. Assets en `?v=15` (CSS 14), `CACHE_NAME` v15. **Pendiente:** objetivo 3 (ayuda); probar en móvil real; `npm test` del servidor; manifest/og-image siguen oscuros.


---

## Sesión — Objetivo 3 (página de ayuda) · 2026-12-20

Hecho: ruta `#/ayuda` con módulo propio `docs/js/modulos/ayuda.js` (+ `.min.js`), enlace «Ayuda» en el menú inferior y botón en Ajustes, 7 secciones + preguntas frecuentes, «Volver al inicio» y «Reportar un problema». Assets en `?v=16` (CSS `?v=15`), `CACHE_NAME = …-v16`. Detalle y checklist completo en `OBJETIVO-3-AYUDA.md`. Sin commit ni push.
