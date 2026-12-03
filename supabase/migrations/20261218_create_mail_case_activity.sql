create table if not exists public.mail_case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.mail_cases(id) on delete cascade,
  event_type text not null check (event_type in ('created', 'status_changed', 'data_updated', 'note')),
  previous_status text check (previous_status in ('pending', 'postponed', 'approved', 'rejected', 'in_progress', 'completed')),
  new_status text check (new_status in ('pending', 'postponed', 'approved', 'rejected', 'in_progress', 'completed')),
  note text,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists mail_case_events_case_created_idx
  on public.mail_case_events(case_id, created_at, id);

alter table public.mail_case_events enable row level security;
revoke all on public.mail_case_events from anon, authenticated;
grant all on public.mail_case_events to service_role;
