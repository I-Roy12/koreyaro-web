-- Core users/profile
create table if not exists users (
  id uuid primary key,
  email text unique not null,
  created_at timestamptz not null default now()
);

create table if not exists profiles (
  user_id uuid primary key references users(id) on delete cascade,
  display_name text not null,
  bio text,
  skills text[] not null default '{}',
  rating_avg numeric(3,2) not null default 0,
  created_at timestamptz not null default now()
);

-- Projects and matching
create table if not exists projects (
  id uuid primary key,
  owner_id uuid not null references users(id) on delete cascade,
  title text not null,
  description text not null,
  category text,
  region text not null default '未設定',
  budget_yen integer,
  deadline date,
  required_skills text[] not null default '{}',
  required_commitment_level smallint not null check (required_commitment_level between 1 and 10),
  status text not null default 'open' check (status in ('open','in_progress','completed','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists applications (
  id uuid primary key,
  project_id uuid not null references projects(id) on delete cascade,
  applicant_id uuid not null references users(id) on delete cascade,
  message text,
  commitment_level smallint not null check (commitment_level between 1 and 10),
  available_days_per_week smallint check (available_days_per_week between 1 and 7),
  available_hours_per_day smallint check (available_hours_per_day between 1 and 24),
  available_hours_per_week smallint,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','withdrawn')),
  created_at timestamptz not null default now(),
  unique(project_id, applicant_id)
);

create table if not exists memberships (
  id uuid primary key,
  project_id uuid not null references projects(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  unique(project_id, user_id)
);

-- Project room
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

create table if not exists messages (
  id uuid primary key,
  project_id uuid not null references projects(id) on delete cascade,
  sender_id uuid not null references users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists tasks (
  id uuid primary key,
  project_id uuid not null references projects(id) on delete cascade,
  assignee_id uuid references users(id) on delete set null,
  title text not null,
  description text,
  status text not null default 'todo' check (status in ('todo','doing','done')),
  due_date date,
  created_at timestamptz not null default now()
);

create table if not exists reviews (
  id uuid primary key,
  project_id uuid not null references projects(id) on delete cascade,
  reviewer_id uuid not null references users(id) on delete cascade,
  reviewee_id uuid not null references users(id) on delete cascade,
  overall_score smallint not null check (overall_score between 1 and 5),
  commitment_fulfillment_score smallint not null check (commitment_fulfillment_score between 1 and 5),
  usefulness_score smallint check (usefulness_score between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

create table if not exists reports (
  id uuid primary key,
  reporter_id uuid not null references users(id) on delete cascade,
  target_type text not null check (target_type in ('user','project','advice_session')),
  target_id uuid not null,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open','investigating','resolved','dismissed')),
  created_at timestamptz not null default now()
);

-- Advice market
create table if not exists advisors (
  id uuid primary key,
  user_id uuid not null unique references users(id) on delete cascade,
  expertises text[] not null default '{}',
  verified_status text not null default 'pending' check (verified_status in ('pending','verified','rejected')),
  base_price_yen integer not null,
  response_sla_hours integer not null default 24,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists advice_sessions (
  id uuid primary key,
  project_id uuid references projects(id) on delete set null,
  requester_id uuid not null references users(id) on delete cascade,
  advisor_id uuid references advisors(id) on delete set null,
  type text not null check (type in ('ai','human')),
  title text not null,
  prompt_context text not null,
  commitment_level_snapshot smallint check (commitment_level_snapshot between 1 and 10),
  price_yen integer not null,
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment','active','answered','closed','refunded')),
  created_at timestamptz not null default now()
);

create table if not exists advice_messages (
  id uuid primary key,
  session_id uuid not null references advice_sessions(id) on delete cascade,
  sender_type text not null check (sender_type in ('requester','ai','advisor')),
  sender_user_id uuid references users(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists advice_payments (
  id uuid primary key,
  session_id uuid not null unique references advice_sessions(id) on delete cascade,
  amount_yen integer not null,
  fee_yen integer not null,
  payout_yen integer not null,
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','failed','refunded')),
  provider text not null default 'stripe',
  provider_ref text,
  created_at timestamptz not null default now()
);

create table if not exists advice_reviews (
  id uuid primary key,
  session_id uuid not null unique references advice_sessions(id) on delete cascade,
  reviewer_id uuid not null references users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  usefulness_score smallint not null check (usefulness_score between 1 and 5),
  commitment_alignment_score smallint not null check (commitment_alignment_score between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

-- AI-native integration and execution telemetry
create table if not exists agent_command_logs (
  id uuid primary key,
  actor_user_id uuid references users(id) on delete set null,
  actor_source text not null check (actor_source in ('web','mobile','assistant','external_ai_device')),
  action text not null,
  payload_json jsonb not null,
  result_ok boolean not null,
  warnings text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists domain_events (
  id uuid primary key,
  aggregate_type text not null,
  aggregate_id uuid not null,
  event_type text not null,
  event_payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_domain_events_aggregate
  on domain_events (aggregate_type, aggregate_id, created_at desc);

create table if not exists agent_persistence_failures (
  id uuid primary key,
  action text not null,
  actor_user_id uuid references users(id) on delete set null,
  payload_json jsonb not null,
  result_json jsonb not null,
  error_message text not null,
  created_at timestamptz not null default now()
);
