# Fase 1 — Entrega interna de cartas entre usuarios

Un usuario registrado puede enviar **una de sus cartas** a otro usuario registrado. Le aparece en
**Cartas recibidas**. La carta sigue cifrada en el cliente, el servidor sigue sin ver texto ni llaves, y el
destinatario **sigue necesitando la llave** (el cifrado de la llave entre usuarios no está implementado).
El flujo de enlace + llave no cambia.

Este ZIP es el proyecto completo ya integrado: no hay que copiar nada a mano. Lo de abajo explica qué
cambió y cómo desplegarlo.

## 1. Despliegue (3 pasos)

1. **Base de datos:** nada manual. `server/src/schema.sql` es idempotente y `initDb()` lo ejecuta al arrancar
   (`create table if not exists entregas …`). Si prefieres aplicarlo a mano antes del deploy: `psql "$DATABASE_URL" -f` con
   el bloque «Fase 1» del final de `schema.sql` (sección 2 de este documento).
2. **Frontend:** `npm run build` (minifica y reinstala dependencias del servidor). Ya están subidos los `.min.js`
   regenerados y el `?v=` pasó de **18 a 19** en `index.html`, `service-worker.js`, `MODULOS_V` (app.js) y `escribir.js`.
   Si cambias cualquier JS fuente después, repite `npm run minify` y sube el `?v=` en los 4 sitios (el test `frontend-integrity` avisa).
3. **API:** `npm start` / redeploy. No hay variables de entorno nuevas.

Verificación: `cd server && npm test`.

## 2. Esquema SQL

Añadido al final de `server/src/schema.sql`:

```sql
create table if not exists entregas (
  id uuid primary key default gen_random_uuid(),
  carta_id text not null references cartas(id) on delete cascade,
  remitente_id uuid not null references usuarios(id) on delete cascade,
  destinatario_id uuid not null references usuarios(id) on delete cascade,
  mensaje_acompanamiento text
    check (mensaje_acompanamiento is null or char_length(mensaje_acompanamiento) <= 280),
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'entregada', 'leida', 'archivada')),
  fecha_envio timestamptz not null default now(),
  fecha_lectura timestamptz,
  constraint entregas_no_a_si_mismo check (remitente_id <> destinatario_id),
  constraint entregas_carta_destinatario_unica unique (carta_id, destinatario_id)
);
create index if not exists entregas_destinatario_fecha on entregas (destinatario_id, fecha_envio desc);
create index if not exists entregas_remitente on entregas (remitente_id);
```

- `unique (carta_id, destinatario_id)`: la misma carta no se envía dos veces a la misma persona (409).
- `on delete cascade`: si el autor borra la carta o cualquiera de los dos borra su cuenta, la entrega desaparece. Borrar la
  cuenta del *destinatario* no afecta a la carta del autor.
- `mensaje_acompanamiento` va **en claro** (no cifrado); la UI lo avisa y bloquea que contenga la llave de esa carta.

### Estados
`pendiente` (recién enviada) → `entregada` (ya apareció en la bandeja del destinatario; lo hace `GET /api/cartas-recibidas`)
→ `leida` (el destinatario pulsó «Abrir carta» con la carta ya disponible) · `archivada`.

## 3. API

Todo con sesión (`Authorization: Bearer …`). Código en `server/src/entregas.js` (no importa Express; `index.js` solo hace
`montarEntregas(app, { auth, wrap })`).

| Endpoint | Body / query | Respuesta |
|---|---|---|
| `GET /api/usuarios/buscar?q=` | `q` ≥ 3 letras | `[{ usuario }]` — prefijo, sin distinguir mayúsculas, máx. 8, sin incluirte. Menos de 3 letras → `[]` |
| `POST /api/entregar-carta` | `{ carta_id, usuario, mensaje? }` (mensaje ≤ 280) | `201 { id, estado, fecha_envio, usuario }` |
| `GET /api/cartas-recibidas` | `?estado=archivadas` para las archivadas | `[{ id, carta_id, remitente, mensaje, estado, fecha_envio, fecha_lectura, destinatario, abre_en, abierta }]` (máx. 100, nunca el contenido cifrado) |
| `PATCH /api/entregas/:id` | `{ estado: "leida" \| "archivada" \| "entregada" }` | `{ id, estado, fecha_lectura }` — solo el destinatario |

Errores: `400` (`carta`, `usuario`, `mensaje`, `estado`, `a_ti_mismo`), `404` (`carta_no_encontrada`, `usuario_no_encontrado`, `no_existe`),
`409 ya_entregada`, `429 espera` (con `Retry-After`). Las claves nuevas ya tienen texto en español en `mensajeUsuario` (app.js).

**Rate limit** (por usuario, en `intentos_auth`, ventana deslizante): búsqueda **30/min**, envío **15/hora**
(constantes `LIMITES` en `entregas.js`). Las búsquedas de menos de 3 letras no gastan cupo.

**CORS:** se añadió `PATCH` a `Access-Control-Allow-Methods` en `index.js`. Sin eso el navegador bloquea el PATCH cuando el
frontend está en otro origen (GitHub Pages).

Reglas de acceso: solo se pueden enviar cartas **propias** (si no, 404 sin revelar si existen); no puedes enviarte una a ti
mismo; solo el destinatario puede cambiar el estado (remitente y terceros reciben 404).

## 4. Frontend

| Archivo | Qué |
|---|---|
| `docs/js/modulos/entregar.js` (nuevo) | Modal «Enviar a un usuario»: búsqueda con debounce, elegir usuario, mensaje opcional, confirmación. Accesible: `role="dialog"`, foco atrapado, Escape, devuelve el foco. Nombres de usuario con `textContent` |
| `docs/js/modulos/recibidas.js` (nuevo) | Vista `#/recibidas`: pestañas Recibidas/Archivadas, «Nueva», mensaje, Abrir / Archivar / Restaurar |
| `docs/js/modulos/escribir.js` | Botón **«Enviar a un usuario de Carta para ti»** en la pantalla post-creación |
| `docs/js/modulos/miscartas.js` | Botón «Enviar a un usuario» por carta (extra: permite enviar cartas ya creadas) |
| `docs/js/app.js` | Ítem «Recibidas» en el menú, ruta `/recibidas`, `CartaCore.cargarModulo`, textos de error |
| `docs/css/app.css` | Estilos propios (el modal reutiliza `.panel-reporte`) y menú compacto para 6–7 enlaces |
| `docs/service-worker.js`, `scripts/minify.mjs` | Módulos nuevos como opcionales del SW (no se descargan en modo ahorro) y en el minificado |

«Abrir carta» lleva al `#/carta/<id>` de siempre: pide la llave como cualquier enlace.

## 5. Pruebas

- `server/test/entregas.test.js` (28 pruebas): acceso, validaciones, duplicados, comodines LIKE, NUL, rate-limit, estados, cascada.
- `server/test/helpers/fake-pool.js`: ampliado con las consultas nuevas y el borrado en cascada.
- `server/test/frontend-integrity.test.js`: módulos nuevos, versiones, menú, ruta, botón, PATCH en CORS.

### Qué se ejecutó y qué no (entorno sin red)
- **Ejecutado y en verde:** `entregas`, `frontend-integrity`, `api-logic`, `caja-crypto`, `caja-like`, `qr`.
- **Recorrido en Chromium (Playwright, 360 px, tema claro y oscuro):** crear carta → botón → modal → búsqueda → elegir → mensaje →
  envío → bandeja del destinatario → archivar/restaurar → abrir → leída; duplicado (409), bloqueo de llave en el mensaje, Escape y foco, mensaje
  escapado (sin HTML), menú de 6 y 7 enlaces sin desbordar. Se usó un servidor de prueba con los **manejadores reales** y el pool en memoria.
- **No ejecutado aquí:** `api-integration.test.js` (necesita `express`, `bcryptjs`, `helmet`, `pg` instalados) ni el SQL contra un
  PostgreSQL real. El SQL se revisó a mano, pero **corre `npm test` y haz un envío de prueba en staging** antes de producción.

## 6. Decisiones y límites a tener en cuenta

- **Descubrimiento de usuarios:** hay un buscador de nombres de usuario para cualquier cuenta con sesión. Mitigado (prefijo, mín. 3 letras,
  máx. 8, solo nombre, rate-limit), pero cualquiera puede sondear nombres. Para una fase siguiente conviene una opción «no aparecer en búsquedas».
- **El mensaje de acompañamiento no está cifrado** y el servidor lo ve. Es un texto corto pensado para «te escribí esto»; la UI lo avisa.
- **«Leída»** se marca al pulsar «Abrir carta» desde la bandeja con la carta ya disponible, no cuando realmente se descifra
  (el servidor no puede saberlo). Si abre el enlace directamente, la entrega seguirá como «Nueva».
- `GET /api/cartas-recibidas` tiene un efecto secundario deliberado: pasa `pendiente` → `entregada`.
- Si el autor **borra la carta**, desaparece también de la bandeja del destinatario (coherente: el enlace deja de funcionar).
- La entrega **no cambia la fecha de apertura**: si `abre_en` es futura, el destinatario ve «Se podrá abrir el …».
- No incluido (fuera de Fase 1): contador de «sin leer» en el menú, vista de «Enviadas» para el remitente, cifrado de la llave
  para el destinatario, y el botón de envío en la pantalla de «carta guardada sin conexión» (cola offline).
