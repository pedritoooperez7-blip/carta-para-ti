# Fase 2 — Apertura automática de cartas recibidas

El destinatario de una carta **enviada internamente** (Fase 1) ya no tiene que teclear la llave: si su
dispositivo tiene un par de claves RSA-OAEP generado con WebCrypto y el remitente conocía la llave de
la carta en el momento de enviarla, la carta se abre sola al pulsar «Abrir carta». El cifrado de la
carta en sí **no cambia**: sigue siendo AES-GCM + PBKDF2 sobre la misma llave de siempre. Lo único
nuevo es que esa llave puede viajar también cifrada con RSA-OAEP, además de (no en vez de) pasarse por
otro canal.

Si cualquier parte de esto falla —navegador sin soporte, destinatario sin clave pública, llave
desconocida por el remitente, otro dispositivo del mismo usuario, IndexedDB bloqueada…— la carta se
comporta exactamente como en Fase 1: pide la llave a mano. **No hay ningún caso en que una carta se
quede sin poder abrirse por culpa de esta fase.**

## 1. Idea de diseño (por qué así)

En vez de inventar una llave simétrica nueva por carta y gestionar su ciclo de vida, se reutiliza la
llave humana que ya existe (la frase que `Caja` deriva con PBKDF2). El remitente, que normalmente ya la
conoce (la escribió él o la tiene guardada en `MIS_LLAVES`), simplemente la cifra con la clave pública
del destinatario antes de enviarla:

```
texto de la carta --(PBKDF2 + AES-GCM, como siempre)--> sobre cifrado   (sin cambios, Fase 1)
llave de la carta --(RSA-OAEP con la clave pública del destinatario)--> llave_cifrada   (nuevo)
```

Ventaja: el flujo de lectura (`Caja.descifrarTexto`, `mostrarCarta`, vista previa del autor, fotos…) no
se toca. Lo único que cambia es *quién* escribe la llave en `sessionStorage` antes de llamar a ese
flujo: antes era la persona tecleándola, ahora puede ser el propio navegador tras descifrar
`llave_cifrada` con la clave privada local.

## 2. Modelo de datos

```sql
alter table usuarios add column if not exists clave_publica text;
alter table usuarios add column if not exists clave_publica_actualizada timestamptz;

alter table entregas add column if not exists llave_cifrada text;
```

- `usuarios.clave_publica`: la clave pública RSA-OAEP del **último dispositivo** que la subió, en
  formato SPKI codificado en base64url. No es secreta: cualquiera puede cifrar con ella, eso es lo que
  permite el cifrado de clave pública.
- `entregas.llave_cifrada`: la llave de esa carta concreta, cifrada con la clave pública del
  destinatario en el momento del envío. Columna nullable: las entregas de Fase 1 (y cualquier envío en
  que no se pudo cifrar) la tienen a `NULL` — **migración suave**, sin tocar filas existentes.
- Igual que en Fase 1, el servidor no ve nunca ni el contenido de la carta ni la llave en claro: solo
  guarda bytes cifrados que no puede descifrar (no tiene ninguna clave privada).
- Límites de tamaño añadidos con `DO/EXCEPTION` para que repetir `schema.sql` no falle si ya existen:
  `clave_publica` ≤ 4000 caracteres, `llave_cifrada` ≤ 2000 (de sobra para RSA de 4096 bits).

`initDb()` ya ejecuta `schema.sql` al arrancar (igual que en Fase 1): **no hace falta ninguna migración
manual**, basta con desplegar.

## 3. API nueva

Todo con sesión (`Authorization: Bearer …`). Nuevo módulo `server/src/claves.js`, montado desde
`index.js` igual que `entregas.js` (no importa Express directamente).

| Endpoint | Body / params | Respuesta |
|---|---|---|
| `POST /api/usuarios/clave-publica` | `{ clave_publica }` (base64url, 50–4000 caracteres) | `{ ok: true }` |
| `GET /api/usuarios/:usuario/clave-publica` | — | `{ clave_publica }` o `404` |

- `POST`: el dispositivo sube (o reemplaza) la clave pública de la cuenta. Si el usuario tiene varios
  dispositivos, el servidor solo recuerda la **última** que se subió; los remitentes cifrarán para ese
  dispositivo. Los demás dispositivos del destinatario siguen pudiendo abrir cualquier carta con la
  llave manual (nunca se bloquean).
- `GET`: lo llama quien va a enviar una carta, justo antes de cifrar la llave. Errores: `404
  usuario_no_encontrado` (no existe esa cuenta) o `404 sin_clave_publica` (existe pero aún no generó su
  par de claves). Con rate-limit (30/min por sesión, igual ventana que la búsqueda de usuarios de
  Fase 1) para no facilitar sondear qué cuentas tienen la función activada.

`POST /api/entregar-carta` (Fase 1) gana un campo opcional:

```jsonc
{ "carta_id": "...", "usuario": "...", "mensaje": "...", "llave_cifrada": "..." } // llave_cifrada es opcional
```

Validación: cadena base64url, máximo 2000 caracteres; si no llega o no pasa la validación, se guarda
`NULL` y la entrega se comporta como en Fase 1 (nunca bloquea el envío). `GET /api/cartas-recibidas`
ahora incluye `llave_cifrada` (o `null`) en cada entrega.

No hay cambios de CORS: ambos endpoints usan los mismos métodos (`GET`/`POST`) ya permitidos.

## 4. Lógica de claves en el cliente (WebCrypto)

Nuevo script raíz `docs/js/llaves.js` (se minifica a `llaves.min.js`, igual que `caja.js`), cargado
justo después de `caja.min.js` y antes de `app.min.js`. Expone `window.Llaves`:

- **`asegurar(api)`** — se llama tras iniciar sesión, tras registrarse y al arrancar la app si ya hay
  sesión. Si este dispositivo no tiene par de claves, lo genera
  (`crypto.subtle.generateKey({ name: "RSA-OAEP", modulusLength: 2048, hash: "SHA-256" }, false, [...])`)
  y sube la pública con `POST /api/usuarios/clave-publica`. Si ya lo tiene, vuelve a subirla (barato,
  idempotente, por si el servidor la perdiera). Nunca lanza: cualquier fallo se traga y el dispositivo
  sigue funcionando con llave manual. Las llamadas concurrentes se deduplican.
- **`cifrarLlavePara(llaveTexto, clavePublicaBase64)`** — usada por quien envía: importa la clave
  pública SPKI del destinatario y cifra la llave con RSA-OAEP. Devuelve una cadena base64url.
- **`descifrarLlave(llaveCifradaBase64)`** — usada por quien recibe: lee la clave privada de este
  dispositivo desde IndexedDB y descifra. Si no hay clave privada, es de otro dispositivo o cualquier
  cosa falla, resuelve a `""` (nunca lanza) para que quien la llama recurra sin más a pedir la llave.
- **`tieneClavePrivada()`** / **`soportado()`** — utilidades de estado, por si se quieren usar en algún
  aviso de interfaz más adelante (no se usan todavía).

### Dónde vive la clave privada (requisito de seguridad)

La clave privada se genera con **`extractable: false`**: WebCrypto ni siquiera permite exportarla
(`crypto.subtle.exportKey` lanzaría un error si se intentara), y el objeto `CryptoKey` se guarda
**directamente** en IndexedDB (`carta-para-ti-llaves` → almacén `pares`), nunca serializado como texto
o como JWK. En ningún punto del código esta clave se convierte en una cadena, ni se manda por `fetch`,
ni se guarda en `localStorage`/`sessionStorage`. Solo se exporta (es pública por definición) la clave
pública, para subirla al servidor.

Limitación conocida y documentada: al no ser exportable, la clave privada está ligada a **este
navegador en este dispositivo**. Si el usuario borra los datos del sitio, cambia de navegador o de
dispositivo, pierde esa clave privada — pero no pierde nada más: simplemente vuelve a pedirse la llave
a mano para las cartas futuras (y para las que ya tenía `llave_cifrada` con la clave antigua), igual que
ya ocurre hoy si se pierde el acceso al dispositivo donde se guardó `MIS_LLAVES`. `asegurar()` generará
un par nuevo y lo subirá, así que los *próximos* envíos que reciba sí se abrirán solos.

## 5. Cambios en el flujo de envío y apertura

### Enviar (`docs/js/modulos/entregar.js`)

Al pulsar «Enviar carta», si el remitente conoce la llave de esa carta (`MIS_LLAVES`, igual que ya se
usaba para avisar si el mensaje la contiene), se intenta:

1. `GET /api/usuarios/<destinatario>/clave-publica`.
2. Si responde con una clave, `Llaves.cifrarLlavePara(llave, clave_publica)`.
3. El resultado (o `null` si cualquier paso de los dos anteriores falla) se manda como
   `llave_cifrada` en `POST /api/entregar-carta`.

Todo dentro de un único `.catch(() => null)`: un fallo aquí nunca impide enviar la carta ni cambia el
mensaje de éxito. El aviso de «no olvides enviarle la llave por otro canal» se mantiene sin cambios,
porque sigue siendo la única vía si el destinatario abre el enlace directo en vez de pasar por
«Recibidas», o si lo hace desde un dispositivo donde no tiene esa clave privada.

### Recibir (`docs/js/modulos/recibidas.js`)

El botón «Abrir carta» ahora lleva también `data-llave="<llave_cifrada o vacío>"`. Al pulsarlo:

```js
if (llaveCifrada && window.Llaves) {
  window.Llaves.descifrarLlave(llaveCifrada)
    .then(llave => { if (llave) sessionStorage.setItem("llave-" + cartaId, llave); })
    .catch(() => {})
    .then(irALaCarta); // navega siempre, con o sin llave
} else {
  irALaCarta();
}
```

`irALaCarta()` es exactamente lo que ya hacía antes (marcar «leída» si procede + `location.hash =
"#/carta/<id>"`). La pieza clave es que **`vistaCarta` en `app.js` no se ha tocado en absoluto**: ya
miraba `sessionStorage.getItem("llave-" + id)` antes de pedir la llave por pantalla (es el mismo
mecanismo que usa un enlace abierto por segunda vez en la misma pestaña). Dejar la llave descifrada ahí
un instante antes de navegar hace que ese camino ya existente se dispare solo, sin pedir nada.

### Arranque / sesión (`docs/js/app.js`)

`Llaves.asegurar(api)` se llama, sin esperar su resultado ni bloquear la navegación:

- al terminar un login con éxito,
- al terminar un registro con éxito,
- al arrancar la app si ya hay una sesión guardada (para que las cuentas creadas en Fase 1, sin clave
  todavía, la generen en su próxima visita).

## 6. Migración suave (requisito explícito)

- **Entregas anteriores a esta fase**: su `llave_cifrada` es `NULL` (columna nueva, filas no tocadas).
  `recibidas.js` las pinta con `data-llave=""`, que es falsy: se navega directo a `irALaCarta()` y se
  pide la llave como siempre.
- **Cuentas creadas en Fase 1**: no tienen `clave_publica`. La primera vez que esa persona entra tras
  desplegar esta fase, `Llaves.asegurar(api)` genera su par y lo sube; a partir de ahí, lo que otros le
  envíen sí podrá cifrarse para ella. Lo que ya tenía en su bandeja sigue pidiendo la llave (no se
  puede cifrar retroactivamente algo que ya se envió).
- **Nada se vuelve obligatorio**: un usuario con un navegador sin WebCrypto/IndexedDB, con las
  cookies/datos del sitio bloqueados, o que simplemente nunca abre la app desde que se desplegó esto,
  sigue en Fase 1 sin ningún error ni aviso molesto.
- **No rompe Fase 1**: los endpoints, columnas y comportamiento de Fase 1 no cambian; solo se añaden
  campos opcionales y endpoints nuevos.

## 7. Seguridad: qué protege esto y qué no

- El servidor nunca tiene la llave de ninguna carta en claro, ni antes ni después de esta fase.
- `llave_cifrada` solo la puede descifrar quien tenga la clave privada correspondiente a la clave
  pública usada para cifrarla; esa clave privada no es exportable y no sale del dispositivo.
- **No es cifrado de extremo a extremo "perfecto"**: si alguien compromete el dispositivo del
  destinatario mientras está desbloqueado (o roba la sesión del navegador, que es exactamente lo mismo
  que ya podía hacer en Fase 1 con el enlace + llave guardada), puede leer lo que ese dispositivo pueda
  descifrar. Esto no es peor que el riesgo que ya existía: `MIS_LLAVES` en `localStorage` ya expone la
  llave de las cartas propias a quien tenga acceso al navegador.
- Al guardar solo la **última** clave pública por cuenta, un usuario con varios dispositivos solo
  tendrá apertura automática en el más reciente que haya subido su clave; los demás no se ven
  perjudicados, simplemente no se benefician de la Fase 2 (piden la llave, como siempre).
- La búsqueda de clave pública por nombre de usuario comparte el mismo problema de descubrimiento que
  ya existía en Fase 1 (`GET /api/usuarios/buscar`): permite sondear qué cuentas existen. Se mitiga
  igual (sesión obligatoria, rate-limit, sin filtrar nada salvo si tiene o no clave pública).

## 8. Archivos tocados o nuevos

**Servidor**
- `server/src/schema.sql` — columnas y checks de Fase 2 (idempotente).
- `server/src/claves.js` — **nuevo**: endpoints de clave pública.
- `server/src/index.js` — monta `claves.js`.
- `server/src/entregas.js` — acepta y devuelve `llave_cifrada`.
- `server/test/helpers/fake-pool.js` — soporta las columnas/consultas nuevas.
- `server/test/claves.test.js` — **nuevo**: 10 pruebas de `claves.js`.

**Frontend**
- `docs/js/llaves.js` / `llaves.min.js` — **nuevo**: par de claves + IndexedDB + cifrar/descifrar.
- `docs/js/modulos/entregar.js` — cifra la llave para el destinatario al enviar (best-effort).
- `docs/js/modulos/recibidas.js` — descifra y abre sola al pulsar «Abrir carta» (best-effort).
- `docs/js/app.js` — `Llaves.asegurar()` en login/registro/arranque, `CartaCore.Llaves`, mensajes de
  error nuevos (`clave_publica`, `sin_clave_publica`, `llave_cifrada`). `MODULOS_V` 19 → 20.
- `docs/js/modulos/escribir.js` — referencia a `qr.min.js` actualizada a la nueva versión.
- `docs/index.html`, `docs/service-worker.js` — `llaves.min.js` añadido al núcleo que se precarga;
  `?v=` 19 → 20 en los archivos existentes (mismo criterio que en Fase 1: todo junto, para que el
  service worker no sirva una mezcla de versiones viejas y nuevas).
- `scripts/minify.mjs` — `llaves.js` añadido a la lista de archivos a minificar.

## 9. Despliegue

1. **Base de datos**: nada manual — `initDb()` aplica `schema.sql` al arrancar, igual que en Fase 1.
2. **Frontend**: ya están regenerados y subidos `app.min.js`, `llaves.min.js`,
   `modulos/entregar.min.js`, `modulos/recibidas.min.js` y `modulos/escribir.min.js` con `esbuild`
   (los mismos que generaría `npm run minify`). Si vuelves a tocar cualquier `.js` fuente, repite
   `npm run minify` y sube el `?v=` donde corresponda (el test `frontend-integrity` avisa si algo queda
   desincronizado).
3. **API**: `npm start` / redeploy. No hay variables de entorno nuevas.

Verificación: `cd server && npm test` (68 pruebas en verde, incluidas las 10 nuevas de `claves.test.js`
y las 28 de `entregas.test.js` sin cambios de comportamiento).

## 10. Qué probar a mano en staging

1. Usuario A (ya existente de Fase 1) entra → se genera su clave y se sube sola (ver `Network`:
   `POST /api/usuarios/clave-publica` tras el login).
2. Usuario B entra por primera vez, también genera la suya.
3. A escribe una carta con apertura inmediata, se queda con la llave en «Mis cartas», y se la envía a B
   desde el modal de entrega.
4. B entra en «Recibidas», pulsa «Abrir carta»: debe abrirse **sin pedir la llave**.
5. Repite el envío pero borra antes los datos del sitio en el navegador de B (o pruébalo en otro
   navegador/perfil): sin clave privada local, «Abrir carta» debe caer en la pantalla de pedir la
   llave, como en Fase 1.
6. Verifica que una entrega hecha **antes** de este despliegue (si hay alguna en staging) sigue
   pidiendo la llave con normalidad.

## 11. No incluido en esta fase (posibles siguientes pasos)

- Varios dispositivos con apertura automática a la vez para una misma cuenta (requeriría guardar una
  clave pública por dispositivo, no una por cuenta, y cifrar la llave una vez por cada clave).
- Reenviar `llave_cifrada` a destinatarios que generan su clave pública **después** de haber recibido
  la carta (hoy, si B no tenía clave pública en el momento del envío, esa entrega concreta queda sin
  `llave_cifrada` para siempre; tocaría volver a enviarla).
- Indicar en la interfaz, antes de enviar, si el destinatario tiene o no apertura automática activada
  (hoy se intenta en silencio y, si no se puede, simplemente no se incluye).
- Revocar/rotar el par de claves desde Ajustes (hoy solo se genera una vez y se reutiliza).
