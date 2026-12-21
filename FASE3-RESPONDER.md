# Fase 3: Responder cartas

## Qué cambia
- `cartas.respuesta_a` (text, FK a `cartas.id`, `on delete set null`): opcional, enlaza una carta con la que responde.
- `POST /api/cartas` acepta `respuesta_a` (opcional). Se valida que exista una entrega
  (`entregas`) con ese `carta_id` destinada a quien está creando la carta: solo puedes
  responder cartas que de verdad te entregaron, no cualquier id.
- `GET /api/cartas/:id` y `GET /api/mis-cartas` ahora devuelven `respuesta_a`.
- `GET /api/cartas-recibidas` devuelve además `es_respuesta` y `es_respuesta_a_mia`
  (si la respuesta es a una carta tuya).
- Frontend:
  - `recibidas.js`: botón **Responder** en cada carta recibida (si se conoce el remitente)
    y etiqueta "↩ Respuesta a una carta tuya" cuando aplica.
  - `escribir.js`: si venís de "Responder", precarga el destinatario, muestra un aviso,
    manda `respuesta_a` al crear la carta y, al terminar, **entrega la carta sola** al
    remitente original (mismo flujo best-effort de cifrar la llave con su clave pública
    que ya usa "Enviar a un usuario"; si falla, igual queda el botón manual).
  - `miscartas.js` y la vista de carta abierta (`app.js`) muestran la etiqueta
    "↩ Es una respuesta / Esta carta es una respuesta a otra" cuando corresponde.
- Nada de esto toca el cifrado: el servidor sigue sin ver texto ni llave; `respuesta_a`
  es solo un id de carta, igual que `carta_id` en `entregas`.

## Integración
1. Aplicar `server/src/schema.sql` (agrega la columna/índice con `if not exists`, seguro de repetir).
2. Desplegar el backend (`entregas.js`, `index.js`).
3. Subir `docs/` — ya se subió la versión de los módulos tocados (`escribir` 17,
   `recibidas` 2, `miscartas` 17) y no hace falta tocar `?v=` del service worker porque
   no se cambiaron assets estáticos cacheados, solo módulos con carga diferida.
4. `npm run verify` antes de desplegar, como siempre.

## Checklist
- [x] Columna `respuesta_a` + índice
- [x] Validación servidor: solo se puede responder algo que te entregaron
- [x] Botón "Responder" en recibidas
- [x] Entrega automática al remitente al responder
- [x] Indicador visual (recibidas, mis cartas, carta abierta)
- [ ] Probado en Railway/PostgreSQL e iPhone/Android físicos (pendiente, como el resto del proyecto)
