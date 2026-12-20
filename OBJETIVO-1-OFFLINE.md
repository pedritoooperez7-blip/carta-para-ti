# Objetivo 1 — Offline / redes lentas (carta-para-ti)

**Fecha:** 2026-12-20 · **Alcance:** solo el objetivo 1. Los objetivos 2 (tema claro) y 3 (página de ayuda) **no se tocaron**.
**Sin commit ni push.** Versión de assets: `?v=14` (CSS `?v=13`), `CACHE_NAME = …-v14`.

## Checklist de lo pedido

### a) Auto-guardado continuo del borrador
- [x] Guarda cada **10 s** si hubo cambios, al salir de un campo, al cambiar fecha/fotos, y al ocultar/cerrar la página.
- [x] Se guarda en **IndexedDB** (sobrevive a cerrar la app) con espejo en `sessionStorage` (lectura rápida).
- [x] Al volver a «Escribir» se restaura solo y sale un aviso suave: «Recuperamos lo que estabas escribiendo.» (con botón «Empezar de nuevo»).
- [x] Nada se sube sin cifrar. El borrador es solo local y expira a los 7 días.
- [x] Si vacías el formulario, el borrador se borra (antes reaparecía).
- [x] El borrador de otra cuenta no se muestra; se borra al cerrar sesión.
- [x] Las fotos no se guardan en el borrador: el aviso dice cuántas hay que volver a elegir.

### b) Cola de acciones pendientes
- [x] Base IndexedDB `carta-para-ti-pending-actions`, almacén `acciones` (el nombre que el SW tenía reservado) + almacén `borradores`.
- [x] Si el POST de crear carta falla por red («Failed to fetch»), la carta **ya cifrada** (texto + fotos) se guarda en la cola. En claro no queda el texto, solo la llave (ver Riesgos).
- [x] Reintento automático: al evento `online`, al volver a la pestaña, al abrir la app, y con espera creciente (20 s → 5 min; 45 s en modo ahorro).
- [x] Botón «Reintentar ahora» (banner y panel de Escribir): comprueba el servidor y envía.
- [x] Al enviarse: aviso «Se envió la carta que tenías pendiente» + «Ver enlace y llave» (enlace, llave, copiar, WhatsApp). La llave se guarda en «Mis cartas».
- [x] Panel «Carta pendiente de enviar» en Escribir (copiar llave, descartar, reintentar).
- [x] **Anti-duplicados:** si el corte ocurrió a mitad de envío (el servidor pudo crearla), antes de reenviar se consulta `/api/mis-cartas` y, si ya existe, se asocia la llave a esa carta en vez de crear otra.
- [x] Errores permanentes (400/413…) no se reintentan: quedan visibles para descartar.
- [x] Background Sync **parcial**: el SW escucha `sync` y avisa a la página abierta para reintentar (Chrome/Android).
- [x] Timeout de envío de cartas subido de 12 s a **45 s** (con 2G/3G, 12 s no alcanzan con fotos).
- [x] Cerrar sesión con cartas pendientes pide confirmación (quedan guardadas para esa cuenta).

### c) Banner de red fijo
- [x] Banner fijo arriba, ancho completo, con safe-area. Empuja hacia abajo los botones fijos y el contenido (no se tapan).
- [x] «Sin conexión» + «Puedes seguir escribiendo: tu borrador se guarda solo en este teléfono.»
- [x] «Conexión lenta – modo ahorro activado» / «Ahorro de datos detectado – modo ahorro activado» (solo en ahorro automático; si el ahorro lo activó el usuario a mano no sale banner).
- [x] «Tienes una carta pendiente de enviar» / «Enviando tu carta pendiente…» / «Una carta pendiente no se pudo enviar».
- [x] «Reintentar ahora» solo cuando corresponde (sin conexión o con cartas pendientes).
- [x] Se oculta al leer una carta (`body.leyendo`), igual que el resto de controles fijos.
- [x] La pastilla `#network-status` queda solo para mensajes pasajeros («Reintentando…», «Cargando…»).

### d) Sin descargas no esenciales en ahorro
- [x] Música: sin cambios (sin `src` hasta que se pide; versión ligera en ahorro). Verificado: no se descarga.
- [x] Módulos y QR: ya se cargaban bajo demanda; verificado que no se piden hasta usarlos.
- [x] **Service Worker:** antes precacheaba módulos y QR en cada instalación. Ahora el núcleo se precachea siempre, y módulos + QR **solo si no hay ahorro de datos / 2G / 3G**. Los opcionales no hacen fallar la instalación (antes un solo fallo de red cancelaba toda la instalación offline).

## Archivos tocados

| Archivo | Cambio |
|---|---|
| `docs/js/app.js` | IndexedDB, borrador durable, auto-guardado, cola + reintentos + anti-duplicados, banner, avisos, `api()` con `timeout`/`forzar`/`ambiguo`, `CartaCore` ampliado, `MODULOS_V=14` |
| `docs/js/modulos/escribir.js` | Restauración con aviso suave, panel de pendientes, envío → cola si falla la red, timeout 45 s, arreglo del botón «Otra carta» |
| `docs/js/modulos/ajustes.js` | Confirmación al cerrar sesión con pendientes; borra borrador local |
| `docs/js/modulos/miscartas.js` | Solo número de versión |
| `docs/service-worker.js` | `v14`, precache núcleo vs. opcional, evento `sync`, comentarios del esquema de la cola |
| `docs/css/app.css` | Estilos de banner, avisos, pendientes (al final del archivo) |
| `docs/index.html` | `?v=` → 14 (CSS 13) |
| `docs/js/*.min.js`, `docs/js/modulos/*.min.js` | Regenerados con esbuild |
| `OBJETIVO-1-OFFLINE.md` | Este archivo |

## Cómo probar (humano)

1. `npm run minify` (si cambias algo) y `node --test server/test/frontend-integrity.test.js`.
2. **Auto-guardado:** Escribir → teclea nombre y texto → espera 10 s (o toca otro campo) → cierra la pestaña/app → vuelve a Escribir → debe aparecer el texto y «Recuperamos lo que estabas escribiendo».
3. **Banner offline:** DevTools → Network → Offline (o modo avión) → banner «Sin conexión» con «Reintentar ahora». Al volver la red desaparece.
4. **Conexión lenta:** DevTools → Network → «Slow 3G»/2G o activar «Ahorro de datos» en Chrome móvil → banner «Conexión lenta – modo ahorro activado»; sin música ni módulos que no se pidieron.
5. **Cola:** en Escribir, rellena todo → pon Offline → «Crear carta» → debe salir «guardada en este dispositivo» y el panel «Carta pendiente de enviar» → quita Offline → en unos segundos sale «Se envió la carta que tenías pendiente» → «Ver enlace y llave».
6. **Servidor caído con red «viva»:** con el servidor parado, crea carta → queda pendiente → banner «Tienes una carta pendiente de enviar» → arranca el servidor → «Reintentar ahora».
7. **Sin duplicados:** comprueba en «Mis cartas» que cada carta aparece una sola vez tras un envío con corte.
8. **Service Worker:** DevTools → Application → Cache Storage → `carta-para-ti-shell-v14` (18 entradas con buena conexión; 14 con ahorro de datos).

## Pruebas que ya se ejecutaron

- `frontend-integrity` + tests de caja/qr: 16/16 en verde.
- Prueba en Chromium real (Playwright, servidor y API simulados): **38 comprobaciones OK** — auto-guardado y restauración, banner offline/lento, cola offline → envío automático, texto cifrado en la cola, anti-duplicado tras corte, «Reintentar ahora», y caída a borrador si no hay IndexedDB.
- El SW se instala y cachea núcleo + opcionales con buena conexión.

## Lo que falta / límites conocidos

- [ ] **Objetivo 2 (tema claro) — no empezado.**
- [ ] **Objetivo 3 (página de ayuda) — no empezado.** Ojo: ya existe una ruta `#/ayuda` servida por `ajustes.js` (`vistaAyuda`) y enlaces «¿Cómo funciona?». Hay que decidir si el nuevo `ayuda.js` la reemplaza.
- [ ] **Tests del servidor** (`npm test` en `server/`) **no se ejecutaron**: aquí no hay red para `npm install`. No se tocó código del servidor.
- [ ] **Probar en un móvil real** (Android/Chrome y iPhone/Safari). Las pruebas fueron en Chromium de escritorio. Background Sync no existe en Safari; allí solo funciona el reintento con la app abierta.
- [ ] **Fotos en el borrador:** no se guardan (solo cuántas eran). Dentro de la cola sí van, cifradas.
- [ ] **Background Sync completo** (enviar con la app cerrada) no es posible sin guardar el token de sesión en el SW. Se dejó fuera a propósito.
- [ ] **Idempotencia en servidor (recomendado):** el anti-duplicados del cliente compara destinatario + fecha de apertura + hora de creación. Lo robusto sería que `POST /api/cartas` aceptara una clave de idempotencia. No se hizo (no era parte del pedido y toca el servidor).
- [ ] **Módulos offline en ahorro:** con ahorro de datos los módulos no se precachean; si el usuario nunca abrió «Escribir» con red y luego entra sin conexión, verá «No se pudo cargar esta sección».

## Riesgos / decisiones a revisar

- La **llave** de una carta pendiente se guarda en IndexedDB en claro (igual que `carta-mis-llaves` ya hace en localStorage), porque hace falta para mostrarla y guardarla en «Mis cartas» al enviarse. El texto de la carta no queda en claro en la cola.
- El **borrador** (texto y llave) queda en claro en el dispositivo hasta enviar, cerrar sesión o 7 días. Antes solo vivía en sessionStorage.
- Una cuenta A con cartas pendientes que cierra sesión: la cola queda en el dispositivo y solo se envía cuando entre la misma cuenta A.
- Cambio menor fuera de lista: el botón «Otra carta» de la pantalla post-creación era un enlace a `#/escribir` estando ya en esa ruta (no hacía nada); ahora recarga el formulario.
