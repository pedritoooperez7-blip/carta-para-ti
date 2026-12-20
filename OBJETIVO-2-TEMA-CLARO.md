# Objetivo 2 — Tema claro (carta-para-ti)

**Fecha:** 2026-12-20 · **Alcance:** solo el objetivo 2. El objetivo 3 (página de ayuda) **no se tocó**; el objetivo 1 se mantiene tal cual.
**Sin commit ni push.** Versión de assets: `?v=15` (CSS `?v=14`), `CACHE_NAME = …-v15`.

## Checklist de lo pedido

- [x] **Tema claro cálido, no blanco puro.** Fondo crema `#f7ece0` con brillo rosado suave, paneles crema, texto tinta `#2e1a22`, acentos rosa `#a8325a` y dorado oscuro `#7a5016`.
- [x] **Preferencia en `localStorage`:** clave `carta-tema` = `"oscuro"` | `"claro"`. Cualquier otro valor se ignora.
- [x] **Valor inicial:** si el usuario nunca eligió, se respeta `prefers-color-scheme`. Mientras no elija, si cambia el tema del teléfono la app lo sigue en vivo; en cuanto elige, el teléfono ya no lo pisa.
- [x] **Clase `tema-claro` en `<body>`** (la pone `app.js` al cargar y al cambiar). Además `data-tema` en `<html>` (lo pone `js/tema.js` antes de pintar, ver Decisiones).
- [x] **Variables CSS equivalentes.** Todos los colores de `app.css` pasaron a variables (`:root` = oscuro, `html[data-tema="claro"], body.tema-claro` = claro). El oscuro queda igual de aspecto.
- [x] **Control en Ajustes:** sección «Apariencia» con dos botones, «Tema oscuro» y «Tema claro» (marca ✓ en el activo, `aria-pressed`, mensaje «Tema claro activado.»). Cambia al instante, sin recargar la pantalla.
- [x] **Contraste revisado** (botones, sobres, textos secundarios, sellos, avisos, banner de red). Valores medidos en el navegador, en la lista de abajo.
- [x] **Modo ahorro independiente del tema.** Probado: ahorro + claro, ahorro + oscuro y sin ahorro + claro; cambiar de tema no toca el ahorro ni descarga música.
- [x] `theme-color` del navegador (barra del móvil) cambia con el tema: `#0f070c` oscuro / `#f7ece0` claro.

### Contraste medido (WCAG, mínimo 4,5:1 para texto)

| Elemento (tema claro) | Contraste |
|---|---|
| Texto principal sobre el fondo | 14,0 |
| Texto secundario / pistas (`--suave`) | 6,6 sobre fondo · 7,1 sobre paneles |
| Acento rosa (kicker, enlaces, botón secundario) | 5,5 |
| Títulos (rosa oscuro) y nombre bajo el sobre | 6,9 |
| Dorado (`.cuando`, «Cerrada/Ábrela», etiquetas de cuenta atrás) | 6,0 |
| Texto del botón principal sobre su degradado | 5,2 – 6,7 |
| Rojo de errores y «Borrar carta» | 5,6 |
| Banner «Sin conexión» (título / detalle / botón «Reintentar ahora») | 12,7 / 7,3 / 6,7 |
| Sello de lacre (letra crema sobre granate) | 8,8 |

- **Sobres:** el papel crema se confundía con el fondo claro (1,3–1,5:1). Se añadió un borde dorado oscuro (`--sobre-borde`) y una sombra cálida; en el tema oscuro el borde es transparente (no cambia nada).

## Archivos tocados

| Archivo | Cambio |
|---|---|
| `docs/css/app.css` | Variables para ambos temas; colores fijos sustituidos por variables; bloque nuevo al final (selector de tema, retoques solo del claro). |
| `docs/js/app.js` | `carta-tema`, `temaGuardado/temaDelSistema/temaActual/aplicarTema/elegirTema`, escucha de `prefers-color-scheme` y de `storage` (otra pestaña), `CartaCore.tema`, `MODULOS_V="15"`. |
| `docs/js/modulos/ajustes.js` | Sección «Apariencia» + botones + mensaje. |
| `docs/js/tema.js` | **Nuevo.** 15 líneas, síncrono en `<head>`: pone `data-tema` y `theme-color` antes del primer pintado (sin parpadeo oscuro→claro). |
| `docs/index.html` | Carga `js/tema.js`; `?v=` → 15 (CSS 14). |
| `docs/service-worker.js` | `v15`; `tema.js` en el núcleo precacheado; versiones al día. |
| `docs/js/modulos/escribir.js`, `miscartas.js` | Solo el número de versión (y `qr.min.js?v=15`). |
| `docs/js/*.min.js`, `docs/js/modulos/*.min.js` | Regenerados con esbuild. |
| `server/test/frontend-integrity.test.js` | Test nuevo del tema (tema.js en head y precacheado, variables CSS, selector en Ajustes). |
| `RAMEN.md` | Resumen de esta sesión. |
| `OBJETIVO-2-TEMA-CLARO.md` | Este archivo. |

## Cómo probar (humano)

1. `npm run minify` (si cambias algo) y `node --test server/test/frontend-integrity.test.js` → debe dar 17/17.
2. **Tema inicial:** borra `carta-tema` (DevTools → Application → Local Storage) y recarga. Con el teléfono/OS en modo claro debe verse crema; en oscuro, como siempre. DevTools → Rendering → «Emulate prefers-color-scheme» para probar ambos.
3. **Cambio manual:** Ajustes → «Apariencia» → «Tema claro» / «Tema oscuro». Cambia al instante, queda ✓ en el activo y sale «Tema claro activado.». Recarga: se mantiene. En Local Storage debe verse `carta-tema = claro`.
4. **Sin parpadeo:** con tema claro guardado, recarga varias veces: no debe aparecer un destello oscuro antes del crema.
5. **Pantallas a revisar en claro:** Sobres (inicio), Escribir, Mis cartas, Ajustes, «Reportar un problema», pantalla de espera del destinatario (cuenta atrás), pantalla «Escribe la clave», carta abierta con fotos y firma, pantalla post-creación (enlace, llave, QR).
6. **Banner de red en claro:** DevTools → Network → Offline: banner «Sin conexión» legible, con «Reintentar ahora». Probar también «Slow 3G» (banner de conexión lenta, tono dorado).
7. **Modo ahorro:** activar «Activar ahorro» y alternar el tema: ambos funcionan a la vez (sin animaciones y con el tema elegido; no se descarga música).
8. **Offline:** con el SW instalado y sin red, recargar: sigue en el tema elegido (`tema.js` va en el precache; Cache Storage → `carta-para-ti-shell-v15`).
9. **Móvil real:** cambiar el tema del teléfono con la app abierta y sin preferencia elegida → la app lo sigue; barra de estado/URL con el color del tema.

## Pruebas que ya se ejecutaron

- `frontend-integrity` + caja/qr: **17/17** en verde (16 anteriores + 1 nuevo).
- Prueba en Chromium real (Playwright, API simulada): **38 comprobaciones OK** — tema inicial según el sistema, preferencia guardada manda sobre el sistema (en ambos sentidos), valor inválido ignorado, selector de Ajustes (estado, mensaje, persistencia tras recargar), convivencia con modo ahorro, cambio del sistema en vivo solo sin preferencia, evento `storage`, contrastes anteriores, banner offline en claro, sin errores JS, y fondo oscuro intacto (`#0f070c`).
- El SW instala con `tema.js` en el caché y la página recarga sin red en tema claro.
- Revisión visual por capturas (390 px de ancho): inicio, Ajustes, Escribir, Reportar, espera del destinatario, pantalla de la llave.

## Lo que falta / límites conocidos

- [ ] **Objetivo 3 (página de ayuda) — no empezado.** Ojo: `#/ayuda` ya existe en `ajustes.js` (`vistaAyuda`); hay que decidir si el nuevo `ayuda.js` la reemplaza.
- [ ] **Tests del servidor** (`npm test` en `server/`) **no se ejecutaron**: aquí no hay red para `npm install`. No se tocó código del servidor.
- [ ] **Probar en móvil real** (Android/Chrome e iPhone/Safari). Las pruebas fueron en Chromium de escritorio.
- [ ] **Carta abierta con fotos reales en claro:** revisada solo por contraste/variables, no con una carta cifrada real (el texto usa `--texto` y `--titulo`; las fotos no cambian).
- [ ] **`site.webmanifest`** (`theme_color`/`background_color`) sigue en oscuro: es un archivo estático y no puede cambiar con la preferencia. Solo afecta a la pantalla de arranque al instalar la app (PWA) y al color inicial de la ventana; la `<meta theme-color>` sí cambia.
- [ ] **Imagen `og-image.png`** (vista previa al compartir enlaces) sigue siendo la oscura; no depende del tema del usuario.
- [ ] **Volver a «automático»:** una vez que el usuario elige, no hay botón para volver a seguir el tema del teléfono (el pedido era solo dos opciones). Se puede añadir un enlace «Usar el del teléfono» que borre `carta-tema`.
- [ ] **Capa de ahorro + tema:** `body.modo-ahorro` quita transiciones/animaciones; el cambio de tema es instantáneo y no usa transiciones, así que no hay interacción. Si más adelante se añade una transición de color, hay que excluirla del ahorro.

## Decisiones a revisar

- **`js/tema.js` externo en vez de un script en línea.** El servidor usa CSP con `script-src 'self'` (sin `'unsafe-inline'`), así que un script en línea en `index.html` se bloquearía. Un archivo propio de 15 líneas, cargado síncrono antes del CSS, evita el parpadeo y pasa la CSP. Cuesta una petición pequeña más (precacheada por el SW). `app.js` repite la misma lógica por si ese archivo no cargara.
- **`:root` sigue siendo el tema oscuro**, así que sin JS o si algo falla la app se ve como siempre.
- **Variables en lugar de duplicar reglas:** el tema claro solo redefine variables (más algunos retoques del banner por tipo y del color de los placeholders), así que cualquier regla nueva que use las variables funcionará en ambos temas.
- Los colores del **papel del sobre, la hoja, el lacre y el icono de play** no cambian con el tema a propósito (son objetos físicos cálidos, crema y granate); solo se les añadió borde/sombra en claro.
- El `.nav` y los botones flotantes usan fondos crema semitransparentes en claro (`--nav-fondo`, `--chip`) para que no queden «hundidos» sobre el crema.
