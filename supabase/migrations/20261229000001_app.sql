-- Domain tables. Durations are minutes.
create table work_entry (
    id uuid primary key default gen_random_uuid(),
    "userId" text not null references "user" (id) on delete cascade,
    fecha date not null,
    entrada text not null,
    salida text not null default '',
    entrada2 text not null default '',
    salida2 text not null default '',
    "horasTurno" integer not null default 0,
    "horasTurno2" integer not null default 0,
    "horasLaborales" integer not null, -- expected that day, frozen when recorded
    "horasExtras" integer not null default 0,
    ubicacion text not null default '',
    observaciones text not null default '',
    "createdAt" timestamptz not null default now(),
    "updatedAt" timestamptz not null default now(),
    unique ("userId", fecha)
);

create table user_settings (
    "userId" text primary key references "user" (id) on delete cascade,
    "salarioMensual" double precision not null default 0,
    "horasJornada" double precision not null default 9,
    "trabajaSabados" boolean not null default false,
    moneda text not null default 'ARS',
    "createdAt" timestamptz not null default now(),
    "updatedAt" timestamptz not null default now()
);

-- Time bank movements that do not come from a work entry. Balance = entries + movements.
create table banco_movimiento (
    id uuid primary key default gen_random_uuid(),
    "userId" text not null references "user" (id) on delete cascade,
    fecha date not null,
    tipo text not null check (tipo in ('compensacion', 'pago', 'ajuste')),
    minutos integer not null check (minutos <> 0 and (tipo = 'ajuste' or minutos < 0)),
    nota text not null default '',
    "createdAt" timestamptz not null default now()
);
create index banco_movimiento_user_fecha on banco_movimiento ("userId", fecha);

create table push_subscription (
    id uuid primary key default gen_random_uuid(),
    "userId" text not null references "user" (id) on delete cascade,
    endpoint text not null,
    p256dh text not null,
    auth text not null,
    "createdAt" timestamptz not null default now(),
    "updatedAt" timestamptz not null default now(),
    unique ("userId", endpoint)
);

-- Closed to the REST API: see the auth migration.
alter table work_entry enable row level security;
alter table user_settings enable row level security;
alter table banco_movimiento enable row level security;
alter table push_subscription enable row level security;
