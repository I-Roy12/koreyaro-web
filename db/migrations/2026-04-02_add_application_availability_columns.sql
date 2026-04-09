alter table applications
  add column if not exists available_days_per_week smallint
  check (available_days_per_week between 1 and 7);

alter table applications
  add column if not exists available_hours_per_day smallint
  check (available_hours_per_day between 1 and 24);
