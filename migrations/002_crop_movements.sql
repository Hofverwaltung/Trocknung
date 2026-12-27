create table if not exists crop_movements (
  id uuid primary key,
  direction text not null check (direction in ('eingang', 'ausgang')),
  article_name text not null,
  article_number text,
  net_weight_t numeric(12, 3) not null check (net_weight_t >= 0),
  occurred_at timestamptz not null,
  first_weighing_at timestamptz,
  first_weight_t numeric(12, 3),
  second_weighing_at timestamptz,
  second_weight_t numeric(12, 3),
  belegnummer text,
  vorgangs_nr text,
  dokument_id text,
  customer_supplier text,
  carrier text,
  vehicle text,
  field_name text,
  contract_nr text,
  info_text text,
  source_filename text,
  source_path text,
  power_event_start timestamptz,
  power_event_end timestamptz,
  power_event_energy_kwh numeric(16, 3),
  power_event_peak_kw numeric(12, 3),
  match_status text not null default 'unmatched' check (match_status in ('matched', 'unmatched', 'manual')),
  match_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists crop_movements_dokument_id_uidx
  on crop_movements (dokument_id)
  where dokument_id is not null;

create unique index if not exists crop_movements_source_filename_uidx
  on crop_movements (source_filename)
  where source_filename is not null;

create index if not exists crop_movements_occurred_at on crop_movements (occurred_at);
create index if not exists crop_movements_article_name on crop_movements (article_name);
create index if not exists crop_movements_match_status on crop_movements (match_status);
