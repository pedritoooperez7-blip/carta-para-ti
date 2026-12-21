# Fase 5: Cartas programadas

## Qué cambia
- Columna `entregas.programada_para` (timestamptz, nullable).
  - `NULL` = entrega inmediata (comportamiento de siempre).
  - Fecha futura = la entrega se crea ya, pero **no aparece** en «Recibidas» del destinatario hasta que llegue ese momento.
- No hace falta cron ni job: se filtra en `GET /api/cartas-recibidas`:
  `(programada_para is null or programada_para <= now())`.
- Al promover `pendiente` → `entregada` también se respeta la fecha.
- `POST /api/entregar-carta` acepta opcional `programada_para` (ISO).
  - Debe ser futura (más de ~1 min) y como máximo 1 año.
  - Si es inválida o demasiado lejana → error claro.
- Frontend (`entregar.js` v3): campo `datetime-local` opcional en el modal de envío.
  - Mensaje de éxito distinto si quedó programada (muestra fecha/hora).
- `GET /api/mis-cartas` devuelve `programadas` (array) por carta: usuario destino + fecha, solo las futuras.
- En Mis cartas se muestra una etiqueta «⏰ Programada para @usuario · fecha».
- Desde Mis cartas el autor puede **cambiar la fecha** o **cancelar** el envío mientras siga siendo futuro.
- El cifrado no se toca. La llave cifrada (Fase 2) sigue funcionando igual.

## Integración
1. Aplicar `server/src/schema.sql` (añade columna + índice con `if not exists`, seguro de repetir).
2. Desplegar backend: `server/src/entregas.js` (reprogramar/cancelar) y `server/src/index.js` (mis-cartas con id).
3. Subir `docs/`: `entregar.js` v3, `miscartas.js` v19, `app.js` (errores), `css/app.css` (etiqueta).
4. Regenerar minificados: `npm run minify`.
5. `npm run verify` antes de desplegar.

## Checklist
- [x] Columna `programada_para` + índice
- [x] Validación en POST (futuro, máx. 1 año)
- [x] Filtro en bandeja de recibidas (lazy, sin cron)
- [x] Campo de fecha/hora en el modal de envío
- [x] Mensaje de éxito diferenciado
- [x] Errores de usuario (`programada_para`, `programada_para_lejos`)
- [x] Mostrar en «Mis cartas» las entregas programadas y su fecha
- [x] Cancelar envío programado (DELETE /api/mis-entregas/:id)
- [x] Reprogramar fecha (PATCH /api/mis-entregas/:id)
- [ ] Probado en Railway/PostgreSQL e iPhone/Android físicos
