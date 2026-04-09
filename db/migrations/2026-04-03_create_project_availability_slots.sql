create table if not exists project_availability_slots (
  id uuid primary key,
  project_id uuid not null references projects(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  start_hour smallint not null check (start_hour between 6 and 23),
  end_hour smallint not null check (end_hour between 7 and 24 and end_hour > start_hour),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, user_id, day_of_week, start_hour, end_hour)
);

alter table project_availability_slots enable row level security;

drop policy if exists availability_slots_select_related on project_availability_slots;
create policy availability_slots_select_related on project_availability_slots
for select using (
  exists (
    select 1 from memberships m
    where m.project_id = project_availability_slots.project_id and m.user_id = auth.uid()
  )
  or exists (
    select 1 from projects p
    where p.id = project_availability_slots.project_id and p.owner_id = auth.uid()
  )
);

drop policy if exists availability_slots_insert_self on project_availability_slots;
create policy availability_slots_insert_self on project_availability_slots
for insert with check (auth.uid() = user_id);

drop policy if exists availability_slots_update_self on project_availability_slots;
create policy availability_slots_update_self on project_availability_slots
for update using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists availability_slots_delete_self on project_availability_slots;
create policy availability_slots_delete_self on project_availability_slots
for delete using (auth.uid() = user_id);
