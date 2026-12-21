create table if not exists usuarios (
  id uuid primary key default gen_random_uuid(),
  usuario text unique not null,
  clave_hash text not null,
  creado timestamptz not null default now()
);

create table if not exists sesiones (
  hash text primary key,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  expira timestamptz not null
);

create table if not exists cartas (
  id text primary key,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  destinatario text not null,
  tipo text not null default 'libre' check (tipo in ('sobre', 'libre')),
  abre_en timestamptz not null,
  sobre jsonb not null,
  whatsapp text,
  creado timestamptz not null default now()
);

alter table cartas add column if not exists whatsapp text;

create table if not exists fotos (
  carta_id text not null references cartas(id) on delete cascade,
  n int not null,
  pack jsonb not null,
  primary key (carta_id, n)
);

-- Intentos de autenticación para rate-limiting (login y registro)
create table if not exists intentos_auth (
  id bigserial primary key,
  clave text not null,
  creado timestamptz not null default now()
);
create index if not exists intentos_auth_clave_creado on intentos_auth (clave, creado);

-- Tabla legacy (se mantiene por compatibilidad)
create table if not exists intentos_login (
  id bigserial primary key,
  creado timestamptz not null default now()
);
create index if not exists intentos_login_creado on intentos_login (creado);

-- ==========================================================================
-- Fase 1: entrega interna de cartas entre usuarios registrados
-- ==========================================================================
-- Una "entrega" enlaza una carta existente con otro usuario. No contiene ni la
-- carta ni la llave: solo apunta a la carta (que sigue cifrada en `cartas`).
-- El destinatario sigue necesitando la llave para leerla.
--  · estado: pendiente (recién enviada) → entregada (ya apareció en su bandeja)
--            → leida (pulsó «Abrir» con la carta ya disponible) · archivada
--  · mensaje_acompanamiento va en claro (no cifrado): texto corto opcional.
--  · Si el autor borra la carta o cualquiera de los dos borra su cuenta, la
--    entrega desaparece (ON DELETE CASCADE).
--  · unique (carta_id, destinatario_id): una carta no se envía dos veces a la misma persona.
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

-- ==========================================================================
-- Fase 2: apertura automática (clave pública/privada por usuario)
-- ==========================================================================
-- Cada usuario puede tener un par de claves RSA-OAEP generado en su dispositivo con
-- WebCrypto. La privada NUNCA sale del dispositivo (no se envía ni se guarda aquí);
-- solo se sube la PÚBLICA, en formato SPKI codificado en base64url.
-- Al enviar una carta, si el destinatario tiene clave pública, el remitente cifra con
-- ella la LLAVE de la carta (la frase que ya usa PBKDF2+AES-GCM, no una llave nueva) y
-- esa llave cifrada se guarda en `entregas.llave_cifrada`. El destinatario la descifra
-- con su clave privada y así evita teclear la llave. Las entregas anteriores a esta fase
-- tienen `llave_cifrada` NULL: siguen pidiendo la llave como siempre (migración suave).
alter table usuarios add column if not exists clave_publica text;
alter table usuarios add column if not exists clave_publica_actualizada timestamptz;

alter table entregas add column if not exists llave_cifrada text;

-- Límite de tamaño por si en el futuro se usan claves RSA mayores (4096 bits ~ 700
-- caracteres en base64url); se añade con DO/EXCEPTION para que repetir el script no falle.
do $$ begin
  alter table entregas add constraint entregas_llave_cifrada_longitud
    check (llave_cifrada is null or char_length(llave_cifrada) <= 2000);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table usuarios add constraint usuarios_clave_publica_longitud
    check (clave_publica is null or char_length(clave_publica) <= 4000);
exception when duplicate_object then null;
end $$;

-- ==========================================================================
-- Fase 3: responder cartas
-- ==========================================================================
-- `respuesta_a` enlaza una carta nueva con la carta que se está respondiendo. Solo guarda el
-- id: el contenido sigue cifrado como siempre. Si la carta original se borra, la respuesta se
-- conserva pero deja de apuntar a nada (SET NULL), nunca se borra en cascada.
alter table cartas add column if not exists respuesta_a text references cartas(id) on delete set null;
create index if not exists cartas_respuesta_a on cartas (respuesta_a) where respuesta_a is not null;

-- ==========================================================================
-- Fase 4: contactos frecuentes
-- ==========================================================================
-- No se crea una tabla nueva: "con quién has intercambiado cartas" ya está en `entregas`
-- (remitente_id / destinatario_id), así que una tabla aparte solo duplicaría datos y podría
-- desincronizarse (por ejemplo si se borra una entrega). En vez de eso, /api/contactos agrega
-- esa misma tabla en caliente. Esto no toca el cifrado en nada: no se guarda ni un byte nuevo
-- de contenido ni de llaves, solo nombres de usuario que ya existen en `entregas`.
-- Este índice cubre "mis envíos ordenados por fecha" igual que `entregas_remitente`, pero con
-- la fecha incluida para que la agregación de contactos no necesite otra pasada por la tabla.
drop index if exists entregas_remitente;
create index if not exists entregas_remitente_fecha on entregas (remitente_id, fecha_envio desc);

-- ==========================================================================
-- Fase 5: cartas programadas
-- ==========================================================================
-- `programada_para` (nullable): si es una fecha futura, la entrega existe pero
-- NO aparece en la bandeja del destinatario hasta que llegue ese momento.
-- No hace falta un cron: se filtra en GET /api/cartas-recibidas
-- (programada_para is null or programada_para <= now()).
-- NULL = entrega inmediata (comportamiento de siempre).
alter table entregas add column if not exists programada_para timestamptz;
create index if not exists entregas_programadas_pendientes
  on entregas (programada_para)
  where programada_para is not null;
