create table if not exists app_settings (
  id integer primary key check (id = 1),
  price_eur_per_kwh numeric(12, 6),
  price_input_unit text not null default 'eur' check (price_input_unit in ('eur', 'ct')),
  updated_at timestamptz not null default now()
);

insert into app_settings (id, price_eur_per_kwh, price_input_unit)
values (1, 0.247000, 'eur')
on conflict (id) do nothing;

create table if not exists app_runtime (
  id integer primary key check (id = 1),
  session_secret text not null,
  local_login_password text,
  local_ingest_token text,
  created_at timestamptz not null default now()
);

create table if not exists readings (
  id uuid primary key,
  recorded_at timestamptz not null,
  energy_kwh numeric(16, 3) not null check (energy_kwh >= 0),
  energy_wh bigint,
  power_kw numeric(12, 3),
  current_l1 numeric(10, 3),
  current_l2 numeric(10, 3),
  current_l3 numeric(10, 3),
  voltage_l1n numeric(10, 2),
  voltage_l2n numeric(10, 2),
  voltage_l3n numeric(10, 2),
  frequency_hz numeric(8, 3),
  meter_name text not null default '',
  slave_id integer,
  meter_state text not null default '',
  have_data boolean,
  delta_kwh numeric(16, 3) not null default 0 check (delta_kwh >= 0),
  source text not null check (source in ('automatisch', 'manuell')),
  created_at timestamptz not null default now()
);

create index if not exists readings_recorded_at on readings (recorded_at);
create index if not exists readings_recorded_at_id on readings (recorded_at, created_at, id);

create table if not exists drying_batches (
  id uuid primary key,
  code text not null unique,
  started_at timestamptz,
  ended_at timestamptz,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists temperature_readings (
  id uuid primary key,
  recorded_at timestamptz not null,
  sensor text not null default '',
  celsius numeric(8, 2),
  created_at timestamptz not null default now()
);

create index if not exists temperature_readings_recorded_at on temperature_readings (recorded_at);

create table if not exists heat_readings (
  id uuid primary key,
  recorded_at timestamptz not null,
  energy_kwh numeric(16, 3),
  power_kw numeric(12, 3),
  created_at timestamptz not null default now()
);

create index if not exists heat_readings_recorded_at on heat_readings (recorded_at);
