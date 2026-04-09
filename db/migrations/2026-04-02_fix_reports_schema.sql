alter table reports
  add column if not exists reporter_id uuid references users(id) on delete cascade;

alter table reports
  add column if not exists target_type text
  check (target_type in ('user','project','advice_session'));

alter table reports
  add column if not exists target_id uuid;

alter table reports
  add column if not exists reason text;

alter table reports
  add column if not exists details text;

alter table reports
  add column if not exists status text default 'open'
  check (status in ('open','investigating','resolved','dismissed'));

alter table reports
  add column if not exists created_at timestamptz not null default now();
