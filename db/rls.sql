-- Supabase RLS baseline policies
-- Apply after db/schema.sql

alter table profiles enable row level security;
alter table projects enable row level security;
alter table applications enable row level security;
alter table memberships enable row level security;
alter table project_availability_slots enable row level security;
alter table messages enable row level security;
alter table tasks enable row level security;
alter table reviews enable row level security;
alter table reports enable row level security;
alter table advisors enable row level security;
alter table advice_sessions enable row level security;
alter table advice_messages enable row level security;
alter table advice_payments enable row level security;
alter table advice_reviews enable row level security;
alter table agent_command_logs enable row level security;
alter table domain_events enable row level security;
alter table agent_persistence_failures enable row level security;

-- profiles
drop policy if exists profiles_select_public on profiles;
create policy profiles_select_public on profiles
for select using (true);

drop policy if exists profiles_update_self on profiles;
create policy profiles_update_self on profiles
for update using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- projects
drop policy if exists projects_select_all on projects;
create policy projects_select_all on projects
for select using (true);

drop policy if exists projects_insert_owner on projects;
create policy projects_insert_owner on projects
for insert with check (auth.uid() = owner_id);

drop policy if exists projects_update_owner on projects;
create policy projects_update_owner on projects
for update using (auth.uid() = owner_id)
with check (auth.uid() = owner_id);

-- applications
drop policy if exists applications_select_related on applications;
create policy applications_select_related on applications
for select using (
  auth.uid() = applicant_id
  or exists (
    select 1 from projects p
    where p.id = applications.project_id and p.owner_id = auth.uid()
  )
);

drop policy if exists applications_insert_self on applications;
create policy applications_insert_self on applications
for insert with check (auth.uid() = applicant_id);

drop policy if exists applications_update_self_or_owner on applications;
create policy applications_update_self_or_owner on applications
for update using (
  auth.uid() = applicant_id
  or exists (
    select 1 from projects p
    where p.id = applications.project_id and p.owner_id = auth.uid()
  )
)
with check (
  auth.uid() = applicant_id
  or exists (
    select 1 from projects p
    where p.id = applications.project_id and p.owner_id = auth.uid()
  )
);

-- memberships
drop policy if exists memberships_select_related on memberships;
create policy memberships_select_related on memberships
for select using (
  auth.uid() = user_id
  or exists (
    select 1 from projects p
    where p.id = memberships.project_id and p.owner_id = auth.uid()
  )
);

-- messages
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

-- messages
drop policy if exists messages_select_member on messages;
create policy messages_select_member on messages
for select using (
  exists (
    select 1 from memberships m
    where m.project_id = messages.project_id and m.user_id = auth.uid()
  )
);

drop policy if exists messages_insert_sender on messages;
create policy messages_insert_sender on messages
for insert with check (
  auth.uid() = sender_id
  and exists (
    select 1 from memberships m
    where m.project_id = messages.project_id and m.user_id = auth.uid()
  )
);

-- tasks
drop policy if exists tasks_select_member on tasks;
create policy tasks_select_member on tasks
for select using (
  exists (
    select 1 from memberships m
    where m.project_id = tasks.project_id and m.user_id = auth.uid()
  )
);

drop policy if exists tasks_insert_member on tasks;
create policy tasks_insert_member on tasks
for insert with check (
  exists (
    select 1 from memberships m
    where m.project_id = tasks.project_id and m.user_id = auth.uid()
  )
);

drop policy if exists tasks_update_member on tasks;
create policy tasks_update_member on tasks
for update using (
  exists (
    select 1 from memberships m
    where m.project_id = tasks.project_id and m.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from memberships m
    where m.project_id = tasks.project_id and m.user_id = auth.uid()
  )
);

-- reviews
drop policy if exists reviews_select_related on reviews;
create policy reviews_select_related on reviews
for select using (auth.uid() = reviewer_id or auth.uid() = reviewee_id);

drop policy if exists reviews_insert_reviewer on reviews;
create policy reviews_insert_reviewer on reviews
for insert with check (auth.uid() = reviewer_id);

-- reports
drop policy if exists reports_insert_reporter on reports;
create policy reports_insert_reporter on reports
for insert with check (auth.uid() = reporter_id);

drop policy if exists reports_select_reporter on reports;
create policy reports_select_reporter on reports
for select using (auth.uid() = reporter_id);

-- advisors
drop policy if exists advisors_select_active on advisors;
create policy advisors_select_active on advisors
for select using (is_active = true or auth.uid() = user_id);

-- advice_sessions
drop policy if exists advice_sessions_select_related on advice_sessions;
create policy advice_sessions_select_related on advice_sessions
for select using (
  auth.uid() = requester_id
  or exists (
    select 1 from advisors a
    where a.id = advice_sessions.advisor_id and a.user_id = auth.uid()
  )
);

drop policy if exists advice_sessions_insert_requester on advice_sessions;
create policy advice_sessions_insert_requester on advice_sessions
for insert with check (auth.uid() = requester_id);

-- advice_messages
drop policy if exists advice_messages_select_related on advice_messages;
create policy advice_messages_select_related on advice_messages
for select using (
  exists (
    select 1 from advice_sessions s
    left join advisors a on a.id = s.advisor_id
    where s.id = advice_messages.session_id
      and (s.requester_id = auth.uid() or a.user_id = auth.uid())
  )
);

drop policy if exists advice_messages_insert_related on advice_messages;
create policy advice_messages_insert_related on advice_messages
for insert with check (
  exists (
    select 1 from advice_sessions s
    left join advisors a on a.id = s.advisor_id
    where s.id = advice_messages.session_id
      and (s.requester_id = auth.uid() or a.user_id = auth.uid())
  )
);

-- advice_payments
drop policy if exists advice_payments_select_related on advice_payments;
create policy advice_payments_select_related on advice_payments
for select using (
  exists (
    select 1 from advice_sessions s
    left join advisors a on a.id = s.advisor_id
    where s.id = advice_payments.session_id
      and (s.requester_id = auth.uid() or a.user_id = auth.uid())
  )
);

-- advice_reviews
drop policy if exists advice_reviews_select_related on advice_reviews;
create policy advice_reviews_select_related on advice_reviews
for select using (auth.uid() = reviewer_id);

drop policy if exists advice_reviews_insert_self on advice_reviews;
create policy advice_reviews_insert_self on advice_reviews
for insert with check (auth.uid() = reviewer_id);

-- Internal audit tables
-- No client policies are created intentionally.
-- Access is limited to server-side service role operations.
