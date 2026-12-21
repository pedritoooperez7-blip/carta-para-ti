# Fase 4: Contactos frecuentes

## Qué cambia
- **Sin tabla nueva.** "Con quién has intercambiado cartas" ya vive en `entregas`
  (remitente_id / destinatario_id, ambos sentidos). Una tabla aparte solo duplicaría
  eso y podría desincronizarse; en vez de eso, `/api/contactos` agrega `entregas` en
  caliente. No se guarda ni un byte nuevo de contenido ni de llaves: cero impacto en
  el cifrado.
- `GET /api/contactos?q=` (con sesión):
  - Sin `q`: tus contactos más frecuentes/recientes (hasta 20), para la lista rápida.
  - Con `q`: filtra **dentro de esos contactos** por prefijo (no es búsqueda global;
    para eso sigue `/api/usuarios/buscar`).
  - Mismo límite de peticiones que la búsqueda de usuarios (30/min).
- Índice: se cambió `entregas_remitente` por `entregas_remitente_fecha (remitente_id, fecha_envio desc)`
  para que la agregación de "a quién le enviaste" no necesite una pasada extra por fecha.

## Frontend
- `entregar.js` (el modal de "Enviar a un usuario", usado tanto desde "Mis cartas" como
  después de crear una carta): al abrirse pide `/api/contactos` una sola vez y muestra
  "Contactos frecuentes" como botones de un toque, **antes** del campo de búsqueda.
  Se filtran al instante según se escribe (sin esperar el debounce ni el mínimo de 3
  letras de la búsqueda global, que sigue igual más abajo). Si la petición falla o no
  hay contactos, simplemente no aparece esa sección: el envío manual sigue funcionando
  exactamente como antes.
- No se tocó `escribir.js`, `recibidas.js` ni `miscartas.js`: todos ya abren este mismo
  modal, así que todos ganan la lista de contactos sin cambios adicionales.

## Integración
1. Aplicar `server/src/schema.sql` (solo reemplaza un índice, `if not exists` / `if exists`, seguro de repetir).
2. Desplegar `server/src/entregas.js` e `server/src/index.js` (ya registra la ruta nueva).
3. Subir `docs/` — se subió la versión de `entregar.js` (v2); el resto de módulos no cambió.
4. `npm run verify` antes de desplegar, como siempre.

## Checklist
- [x] Contactos derivados automáticamente de `entregas` (sin tabla nueva, sin cifrado tocado)
- [x] Endpoint `/api/contactos` (lista rápida + filtro)
- [x] Lista rápida de un toque en el modal de envío
- [x] Buscar/filtrar dentro de esa lista al instante
- [ ] Probado en Railway/PostgreSQL e iPhone/Android físicos (pendiente, como el resto del proyecto)
