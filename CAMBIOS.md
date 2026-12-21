# Cambios — carta-para-ti (FASES 1–3)

**Fecha del paquete:** 2026-12-19 (incluye sesión 2, de auditoría y refuerzo)  
**Alcance:** mejoras prioritarias de revisión (flujo de llaves, PWA, seguridad, rendimiento, borrador offline, cuenta).  
**Estado:** código listo para revisar y desplegar. Este ZIP **no incluye** historial `.git`.

> **Nota de la sesión 2:** este paquete parte de un ZIP previo que ya decía tener FASE 1+2+3 completas.
> Se auditó ese ZIP contra el prompt original en vez de confiar en su propio handoff, y se encontró que
> el punto 12 (tests) estaba sobrestimado: faltaban pruebas de integración reales contra la API (solo
> había simulaciones). Se añadieron (`server/test/api-integration.test.js` + un pool de Postgres falso
> en memoria) y se implementó la mejora opcional de cifrar el export de llaves con frase maestra (punto 2).
> Detalle completo, incluida una limitación honesta sobre qué se pudo ejecutar en este entorno, en
> **RAMEN.md → "Sesión 2 — auditoría y refuerzos"**.

> **Nota de la sesión 3:** se completó lo que faltaba y se corrigieron fallos reales detectados al probar en un navegador
> (Playwright con la API simulada): (1) QR de la llave (punto 1) con generador propio `docs/js/qr.js`, verificado decodificándolo;
> (2) modularización real (punto 14): `escribir`, `miscartas` y `ajustes` salen de `app.js` (90 KB → 46 KB) y se cargan bajo demanda;
> (3) bug heredado: `publicarCore()` estaba dentro de `actualizarBotonesMusica`, así que `CartaCore` casi nunca existía;
> (4) bug heredado del manifest: `start_url`/`scope` `"./"` se resolvían a `/assets/` (punto 4);
> (5) «Mis cartas» vacío no tenía botón de importar llaves (punto 2) y el import no validaba el contenido;
> (6) música ligera real (punto 8); (7) errores sin códigos técnicos en crear carta (punto 10).
> Detalle en **RAMEN.md → "Sesión 3"**.

> **Nota de la Fase 1 (entregas internas):** un usuario registrado puede enviar una carta propia a otro usuario (aparece en «Cartas recibidas»; la llave sigue yendo aparte). Detalle, API, esquema y límites en **FASE1-ENTREGAS.md**.

> **Nota de la Fase 2 (apertura automática):** el destinatario de una entrega interna ya no tiene que teclear la llave si su
> dispositivo generó un par de claves RSA-OAEP (WebCrypto) y el remitente la conocía al enviar: la llave de la carta viaja
> también cifrada con la clave pública del destinatario (`entregas.llave_cifrada`) y se descifra sola con la clave privada
> local (no exportable, guardada en IndexedDB; nunca sale del dispositivo). Si algo de esto no aplica, se pide la llave a
> mano como en Fase 1 — migración suave, nada se rompe. Detalle completo en **FASE2-APERTURA-AUTOMATICA.md**.

---

## Cómo usar este paquete

1. Descomprime el ZIP.
2. Revisa `CAMBIOS.md` (este archivo) y `RAMEN.md` (handoff operativo).
3. Pruebas rápidas:
   ```bash
   cd server && npm install && npm test
   cd .. && npm run minify
   ```
4. Copia los archivos al repositorio o despliega en Railway según tu flujo habitual.
5. **Importante:** el frontend de producción carga `docs/js/app.min.js` y `caja.min.js`. Si editas `app.js`, ejecuta `npm run minify` antes de publicar.

---

## FASE 1 — Imprescindible

### 1. Flujo post-creación de carta (no perder la llave)
- Pantalla tras crear carta con:
  - Enlace y llave visibles
  - Botones: copiar enlace, copiar llave, WhatsApp (enlace y llave por separado)
  - **Descarga de archivo `.txt`** con enlace + llave + fecha
  - Checklist: 1) copia enlace 2) envía llave por otro canal 3) guárdala tú también
  - Aviso explícito: sin la llave nadie (ni el autor) puede leer; el servidor no la tiene
- Sigue guardando en `localStorage` (`carta-mis-llaves`), sin depender solo de eso

**Archivos:** `docs/js/app.js`

### 2. Export / import local de llaves
- En **Mis cartas**: exportar JSON con las llaves del dispositivo
- Importar y **fusionar** en `carta-mis-llaves`
- Sin subir nada al API (solo local)
- **Añadido en sesión 2:** campo opcional de frase maestra; si se rellena, el archivo se cifra con `Caja` (AES-GCM + PBKDF2) y hace falta la misma frase para importarlo. En blanco, el archivo sale sin proteger (como antes).

**Archivos:** `docs/js/app.js`

### 3. Smoke / integridad de `app.js`
- `app.js` no es placeholder (~87 KB fuente)
- Script de minificación **falla** si el bundle es demasiado pequeño
- Checklist post-deploy en `README.md`

**Archivos:** `scripts/minify.mjs`, `README.md`

### 4. Manifest / PWA alineado al host real
- `start_url`, `scope`, `id` e iconos en **raíz** (producción Railway), no `/carta-para-ti/`

**Archivos:** `docs/assets/site.webmanifest`

### 5. Backups documentados
- Cómo hacer backup/restore de PostgreSQL en Railway (`pg_dump` / panel)
- Aviso: sin backup no se recuperan cuentas ni paquetes cifrados

**Archivos:** `README.md`, `docs/ops.md` (nuevo)

### 6. Pantalla de espera del destinatario
- Texto claro: guardar el enlace, no hace falta cuenta, volver en la fecha
- Botón copiar enlace
- Cuenta atrás **menos agresiva** en modo ahorro / saveData / red lenta (intervalo 30 s, sin segundos)

**Archivos:** `docs/js/app.js`

### 7. Borrador si falla el POST de creación
- Si falla por red (`Failed to fetch`), no se pierde el formulario
- Borrador en `sessionStorage` y recuperación al volver a **Escribir**

**Archivos:** `docs/js/app.js`

---

## FASE 2 — Rendimiento, seguridad, calidad

### 8. Reducir peso de assets
- Minificación con esbuild: `docs/js/app.min.js`, `docs/js/caja.min.js`
- `index.html` y service worker apuntan a los `.min.js` (`?v=12`)
- Música: `preload="none"`; **no se precarga** en modo ahorro / saveData / conexión lenta (solo si el usuario pulsa ♪)

**Archivos:** `scripts/minify.mjs`, `docs/js/*.min.js`, `docs/index.html`, `docs/service-worker.js`, `docs/js/app.js`

### 9. CSP y cabeceras
- Content-Security-Policy activa en Helmet (scripts/styles/img/connect limitados)
- Nota de riesgo SSL (`rejectUnauthorized: false`) en `db.js` y `ops.md`

**Archivos:** `server/src/index.js`, `server/src/db.js`, `docs/ops.md`

### 10. Mensajes de error legibles + feedback de red
- `mensajeUsuario()` traduce códigos API a español
- En reintentos GET: “Reintentando…” / “Sin conexión. Reintentando…”

**Archivos:** `docs/js/app.js`

### 11. Accesibilidad básica
- Mejor contraste de textos secundarios (`--suave`)
- `role="alert"` / `aria-live` en errores de formulario
- `focus-visible` en botones y sobres

**Archivos:** `docs/css/app.css`, `docs/js/app.js`

### 12. Pruebas ampliadas
- `server/test/api-logic.test.js` — packs, fechas, whatsapp (validaciones puras)
- `server/test/caja-crypto.test.js` / `caja-like.test.js` — cifrar/descifrar estilo Caja
- **16 tests** en verde con `npm test` (sin base de datos)
- **Añadido en sesión 2:** `server/test/api-integration.test.js` — la app de Express real
  (no una simulación) con un pool de Postgres en memoria (`test/helpers/fake-pool.js`):
  registro, login + rate limit real (429 tras 5 intentos), crear carta, carta cerrada vs
  abierta y autor vs tercero, borrar carta ajena vs propia, borrar cuenta. **No se pudo
  ejecutar de punta a punta en el entorno de la sesión 2 por falta de red** (no se pudo
  completar `npm install` de express/pg/helmet/bcryptjs ahí); sí se verificó por separado
  la lógica del pool falso contra las consultas SQL exactas de `index.js`. Ejecuta
  `cd server && npm install && npm test` para confirmarlo en un entorno con red.

**Archivos:** `server/test/*`, `server/test/helpers/fake-pool.js`, y en `server/src/db.js`
/ `index.js` un cambio mínimo y no invasivo para permitir inyectar el pool falso en tests
(`export let pool` + `_setPool`, y `main()` solo arranca si el archivo se ejecuta
directamente). El comportamiento en producción no cambia.

### 13. README y transparencia
- Arquitectura, minify, CSP, llaves, tests
- En reportes/ideas por WhatsApp: el mensaje va al **autor del proyecto**; no se envía el contenido de la carta al servidor

**Archivos:** `README.md`, `docs/js/app.js`

---

## FASE 3 — Futuro / cuenta y offline

### 14. Modularizar `app.js`
- Carga diferida de `docs/js/modulos/{inicio,escribir,carta,ajustes}.js`
- `CartaCore` + `cargarModulo()` en el router
- La implementación canónica de las vistas sigue en `app.js` (estable); los módulos permiten extender por ruta

**Archivos:** `docs/js/app.js`, `docs/js/modulos/*`

### 15. Borrador offline ampliado
- Auto-guardado al escribir (debounce)
- Flag `pendienteEnvio` si falló el envío
- Aviso al recuperar la red
- No se sube nada sin cifrar en el cliente

**Archivos:** `docs/js/app.js`

### 16. Sin recuperación de contraseña
- Documentado en **Ajustes**, **Ayuda** y README
- Se refuerza exportar llaves desde Mis cartas

**Archivos:** `docs/js/app.js`, `README.md`

### 17. Política de retención / borrado de cuenta
- Texto en Ajustes sobre qué guarda el servidor y qué implica borrar
- Endpoint `DELETE /api/cuenta` (borra usuario; CASCADE elimina sesiones, cartas y fotos)
- Confirmación escribiendo el nombre de usuario

**Archivos:** `server/src/index.js`, `docs/js/app.js`

---

## Archivos nuevos (resumen)

| Ruta | Descripción |
|------|-------------|
| `CAMBIOS.md` | Este documento |
| `RAMEN.md` | Handoff operativo entre sesiones |
| `docs/ops.md` | Backups, SSL, smoke |
| `docs/js/app.min.js` | Bundle minificado del SPA |
| `docs/js/caja.min.js` | Bundle minificado del cifrado |
| `docs/js/modulos/*.js` | Módulos de ruta (carga diferida) |
| `scripts/minify.mjs` | Script de minificación |
| `server/test/api-logic.test.js` | Tests de validación |
| `server/test/caja-crypto.test.js` | Test de cifrado |
| `server/test/api-integration.test.js` | **Sesión 2:** tests de integración HTTP reales |
| `server/test/helpers/fake-pool.js` | **Sesión 2:** pool de Postgres en memoria para tests |

## Archivos modificados (principales)

- `docs/js/app.js`, `docs/css/app.css`, `docs/index.html`
- `docs/assets/site.webmanifest`, `docs/service-worker.js`
- `server/src/index.js`, `server/src/db.js`
- `README.md`, `package.json`

---

## Invariantes (no se tocaron)

- Cifrado solo en cliente (AES-GCM + PBKDF2 en `caja.js`); el servidor **no** recibe llaves en claro
- Fechas de apertura en zona **America/Havana** (hora de Cuba)
- Rate limit y auth existentes
- Destinatario abre con enlace + llave; no necesita cuenta

---

## Checklist post-despliegue

1. `GET /api/health` → OK  
2. Carga de `/` sin errores de consola  
3. Crear carta de prueba → checklist + descarga de llave  
4. Exportar llaves en Mis cartas  
5. Abrir `#/carta/<id>` de una carta futura (pantalla de espera)  
6. Verificar cabecera `Content-Security-Policy` en respuestas del servidor  
7. Confirmar que se sirven `app.min.js?v=12` y `caja.min.js?v=12`

---

## Notas

- **No** se hizo commit ni push desde el entorno de trabajo; integra tú los archivos en tu repo.
- Prueba “Borrar mi cuenta” solo en un entorno de prueba.
- La música (`musica.mp3` ~1,6 MB) se mantiene; no se carga por defecto en modo ahorro.
