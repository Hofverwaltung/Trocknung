create table if not exists moisture_samples (
  id uuid primary key,
  sampled_at timestamptz not null,
  sampling_point text not null,
  moisture_percent numeric(6, 2) not null check (moisture_percent >= 0 and moisture_percent <= 50),
  article_name text,
  hectoliter_weight numeric(8, 2),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists moisture_samples_sampled_at on moisture_samples (sampled_at desc);
create index if not exists moisture_samples_sampling_point on moisture_samples (sampling_point);
