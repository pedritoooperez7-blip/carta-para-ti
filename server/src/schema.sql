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
