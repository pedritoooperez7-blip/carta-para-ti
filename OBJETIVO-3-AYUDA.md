# Objetivo 3 — Página de ayuda (carta-para-ti)

**Fecha:** 2026-12-20 · **Alcance:** solo el objetivo 3. Los objetivos 1 (offline) y 2 (tema claro) se mantienen tal cual; no se tocó nada de su lógica.
**Sin commit ni push.** Versión de assets: `?v=16` (CSS `?v=15`), `CACHE_NAME = …-v16`.

Con este, los 3 objetivos del pedido original quedan cubiertos (ver «Estado global» al final).

## Checklist de lo pedido

### Ruta y módulo
- [x] Ruta `#/ayuda` con **carga diferida**: `app.js` pide `js/modulos/ayuda.min.js?v=16` solo al entrar (verificado: no se descarga antes).
- [x] Nuevo módulo `docs/js/modulos/ayuda.js` **+ versión minificada** `ayuda.min.js` (el proyecto las exige: `scripts/minify.mjs` y el test de integridad).
- [x] **Pública**: se puede ver sin iniciar sesión (ya la enlazaban «¿Cómo funciona?» de las pantallas de inicio).
- [x] La vista antigua `vistaAyuda` (que vivía dentro de `ajustes.js`) se **reemplazó**: se eliminó de `ajustes.js`; no queda texto duplicado ni desactualizado.
- [x] Si el módulo no baja (sin red), sale el mensaje claro «No se pudo cargar esta sección. Revisa la conexión e inténtalo de nuevo.» (verificado).

### Enlaces
- [x] Enlace **«Ayuda» en el menú** inferior: con sesión (Sobres · Escribir · Mis cartas · Ajustes · Ayuda; con admin además Panel) y sin sesión (Sobres · Entrar · Registro · Ayuda). Queda marcada como activa al estar en la ayuda.
- [x] Botón **«Cómo funciona (ayuda)»** en Ajustes → sección «Ayuda y sugerencias».
- [x] Se mantienen los enlaces «¿Cómo funciona?» que ya había en el inicio.
- [x] El menú con 5–6 enlaces **cabe en móviles de 320, 360 y 390 px** sin desbordar (clase nueva `nav-denso`, letra y espacios algo menores solo cuando hay 5 o más enlaces); los toques siguen ≥ 44 px de alto.

### Contenido (español claro, párrafos de 2–3 líneas)
- [x] 1. ¿Qué es esta app?
- [x] 2. La llave es lo más importante — sin ella nadie abre la carta, ni quien la recibe, ni el autor; el servidor no la tiene.
- [x] 3. Cómo compartir — enlace por un canal, llave por otro.
- [x] 4. Si se corta el internet — borrador automático, fotos que hay que volver a elegir, carta pendiente cifrada, reintento solo y «Reintentar ahora», aviso de no cerrar sesión con una carta pendiente. (Coincide con lo que de verdad hace el objetivo 1.)
- [x] 5. Modo ahorro — cuándo se activa, qué hace (menos animaciones, música solo al pedirla y ligera, partes de la app bajo demanda) y que el cifrado no cambia.
- [x] 6. Sin recuperación de contraseña — por qué y por qué conviene exportar las llaves desde «Mis cartas».
- [x] 7. Preguntas frecuentes (se despliegan al tocar): ¿puedo editar una carta enviada? (no; el servidor no tiene ninguna ruta para editar, se borra y se escribe otra) · ¿qué pasa si borro la cuenta? · ¿las fotos van cifradas? (sí) · y dos extra útiles: ¿la persona necesita cuenta? · «puse la llave y no abre».
- [x] **Índice** de secciones arriba (botones que desplazan a cada sección sin cambiar la dirección `#/ayuda`, que sería interpretada como otra ruta).
- [x] Botón **«Volver al inicio»** y botón **«Reportar un problema»** (abre el mismo panel de WhatsApp que el botón «!» de siempre).
- [x] Enlace final «Escribir una carta».

### Estética y accesibilidad
- [x] Misma estética: kicker, título cursivo, paneles y botones de la app; **solo variables CSS**, así que funciona en **tema oscuro y claro** (revisado con capturas de los dos).
- [x] Títulos en `<h2>` con `aria-labelledby`, preguntas con `<details>/<summary>` (accesibles de serie y sin JS extra), foco visible, objetivos táctiles ≥ 44 px.
- [x] Modo ahorro: sin animaciones extra (el desplazamiento del índice es instantáneo en ahorro).
- [x] La última línea de la página queda por encima del menú inferior (comprobado).

### Offline
- [x] `ayuda.min.js` está en la lista de **opcionales** del Service Worker (`LAZY_URLS`): se precachea con buena conexión y **no** en ahorro/2G/3G (coherente con el objetivo 1d). Si no se precacheó, se guarda en caché la primera vez que se abre.
- [x] Verificado con el SW real: instala `carta-para-ti-shell-v16` con `ayuda.min.js?v=16`; **sin conexión la ayuda abre** y el banner «Sin conexión» sigue arriba.

## Archivos tocados

| Archivo | Cambio |
|---|---|
| `docs/js/modulos/ayuda.js` + `ayuda.min.js` | **Nuevos.** Página de ayuda completa. |
| `docs/js/modulos/ajustes.js` + `ajustes.min.js` | Se quitó `vistaAyuda` (pasó a `ayuda.js`); botón «Cómo funciona (ayuda)»; versión 16. |
| `docs/js/app.js` + `app.min.js` | Ruta `/ayuda` → módulo `ayuda`; enlace «Ayuda» en el menú; clase `nav-denso`; `MODULOS_V = "16"`. |
| `docs/css/app.css` | Bloque nuevo al final: estilos de la ayuda y `nav-denso`. Solo variables; nada existente se modificó. |
| `docs/service-worker.js` | `v16`; `ayuda.min.js` en `LAZY_URLS`; `app.css?v=15`. |
| `docs/index.html` | `?v=` → 16 (CSS 15). |
| `docs/js/modulos/escribir.js`, `miscartas.js` (+ `.min.js`), `caja.min.js`, `qr.min.js` | Solo número de versión / regenerados con esbuild. |
| `scripts/minify.mjs` | Añade `ayuda.js`. |
| `server/test/frontend-integrity.test.js` | Test nuevo de la ayuda + `ayuda.min.js` en las listas de bundles y versiones. |
| `README.md`, `RAMEN.md`, `OBJETIVO-3-AYUDA.md` | Documentación. |

## Cómo probar (humano)

1. `npm run minify` (si cambias algo) y `node --test server/test/frontend-integrity.test.js` → **7/7**.
2. **Sin sesión:** abre `…/#/ayuda`. Deben verse el índice, las 7 secciones y los botones del final. En el menú, «Ayuda» aparece marcada.
3. **Con sesión:** Ajustes → «Cómo funciona (ayuda)». El menú inferior muestra 5 enlaces (6 si eres admin) y no se corta en pantallas chicas.
4. **Índice:** toca «Modo ahorro» → baja a esa sección y la dirección sigue siendo `#/ayuda`.
5. **Preguntas frecuentes:** toca una pregunta → se despliega la respuesta.
6. **Botones:** «Reportar un problema» abre el panel; «Volver al inicio» lleva al inicio.
7. **Tema claro:** Ajustes → «Tema claro» y vuelve a la ayuda: texto legible, paneles y botones crema. Repite en oscuro.
8. **Offline:** DevTools → Network → Offline (con la app ya abierta una vez en buena conexión) → toca «Ayuda» en el menú: abre igual y aparece el banner «Sin conexión».
9. **Carga bajo demanda:** DevTools → Network: `ayuda.min.js?v=16` solo se pide al entrar en la ayuda. Con «Activar ahorro» tampoco se precachea.
10. **Móvil real:** abrir `#/ayuda`, usar el índice y las preguntas con el dedo; comprobar el menú de 5 enlaces.

## Pruebas que ya se ejecutaron

- `frontend-integrity`: **7/7** (6 anteriores + 1 nuevo de la ayuda); `caja-crypto`, `caja-like`, `qr`: en verde.
- Chromium real (Playwright, API simulada), **todo OK** y sin errores JS:
  - Ayuda en tema oscuro y claro: 7 secciones, preguntas, índice, «Reportar», «Volver», enlace activo, sin scroll horizontal a 360 px.
  - Menú con sesión (5 enlaces) y admin (6) a 320/360/390 px: sin desborde, toques ≥ 44 px.
  - Ajustes → ayuda; carga bajo demanda; mensaje claro cuando el módulo no baja.
  - SW real: precache de `ayuda.min.js?v=16` y la ayuda abre sin conexión.
- Revisión visual por capturas (oscuro y claro, 360 px).

## Lo que falta / límites conocidos

- [ ] **Tests del servidor completos** (`npm test` en `server/`): no se ejecutaron `api-logic` ni `api-integration` porque aquí no hay red para `npm install`. No se tocó código del servidor.
- [ ] **Probar en móvil real** (Android/Chrome e iPhone/Safari). Las pruebas fueron en Chromium de escritorio con viewport de móvil.
- [ ] **Redacción final:** los textos están pensados para el público cubano, pero conviene que los lea una persona real antes de publicar (sobre todo la sección 4 y las preguntas frecuentes).
- [ ] **Texto de la ayuda no está en el servidor ni indexado:** la ruta es `#/ayuda` (hash) y el sitio tiene `noindex`; no hace falta tocar `sitemap.xml`.
- [ ] **Volver al inicio** (no «a la pantalla anterior»): a propósito, porque `#/ayuda` puede abrirse directamente y no hay una pantalla anterior fiable. Si se prefiere, se puede cambiar a «Volver» con `history.back()`.
- [ ] Con **ahorro de datos / 2G-3G** el módulo no se precachea (decisión del objetivo 1d): la primera vez que se abre la ayuda hay que tener conexión; después queda en caché.
- [ ] Reportes de la ayuda usan el mismo WhatsApp del autor ya existente en `app.js`; no se añadió ningún canal nuevo.

## Estado global de los 3 objetivos

| Objetivo | Estado | Documento |
|---|---|---|
| 1. Offline / redes lentas | Hecho | `OBJETIVO-1-OFFLINE.md` |
| 2. Tema claro | Hecho | `OBJETIVO-2-TEMA-CLARO.md` |
| 3. Página de ayuda | **Hecho (este)** | `OBJETIVO-3-AYUDA.md` |

Pendientes que quedan **fuera de los 3 objetivos** y que no se hicieron: pruebas en móvil real, ejecutar la suite completa del servidor con `npm install`, y desplegar (sin commit/push desde aquí).
