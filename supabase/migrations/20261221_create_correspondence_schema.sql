do $$
begin
  create type public.correspondence_direction as enum ('incoming', 'outgoing');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.correspondence_status as enum ('registered', 'in_progress', 'awaiting_reply', 'completed', 'archived');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.correspondence (
  id uuid primary key default gen_random_uuid(),
  reference_number text not null unique,
  direction public.correspondence_direction not null,
  subject text not null,
  source_name text,
  destination_name text,
  status public.correspondence_status not null default 'registered',
  confidentiality text not null default 'normal' check (confidentiality in ('normal', 'confidential', 'secret')),
  document_date date,
  received_at timestamptz,
  due_at timestamptz,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  assigned_to uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.correspondence_events (
  id uuid primary key default gen_random_uuid(),
  correspondence_id uuid not null references public.correspondence (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  event_type text not null,
  note text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists correspondence_direction_status_idx
  on public.correspondence (direction, status);
create index if not exists correspondence_created_at_idx
  on public.correspondence (created_at desc);
create index if not exists correspondence_assigned_to_idx
  on public.correspondence (assigned_to);
create index if not exists correspondence_events_parent_idx
  on public.correspondence_events (correspondence_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.correspondence enable row level security;
alter table public.correspondence_events enable row level security;

drop policy if exists "Users can read their profile; admins can read all profiles" on public.profiles;
create policy "Users can read their profile; admins can read all profiles"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_mail_admin()));

drop policy if exists "Admins can manage profiles" on public.profiles;
create policy "Admins can manage profiles"
  on public.profiles for all to authenticated
  using ((select public.is_mail_admin()))
  with check ((select public.is_mail_admin()));

drop policy if exists "Users can read assigned or created correspondence" on public.correspondence;
create policy "Users can read assigned or created correspondence"
  on public.correspondence for select to authenticated
  using (
    (select public.is_mail_admin())
    or created_by = (select auth.uid())
    or assigned_to = (select auth.uid())
  );

drop policy if exists "Authenticated users can register correspondence" on public.correspondence;
create policy "Authenticated users can register correspondence"
  on public.correspondence for insert to authenticated
  with check (created_by = (select auth.uid()));

drop policy if exists "Admins and involved users can update correspondence" on public.correspondence;
create policy "Admins and involved users can update correspondence"
  on public.correspondence for update to authenticated
  using (
    (select public.is_mail_admin())
    or created_by = (select auth.uid())
    or assigned_to = (select auth.uid())
  )
  with check (
    (select public.is_mail_admin())
    or created_by = (select auth.uid())
    or assigned_to = (select auth.uid())
  );

drop policy if exists "Users can read events for correspondence they can access" on public.correspondence_events;
create policy "Users can read events for correspondence they can access"
  on public.correspondence_events for select to authenticated
  using (
    exists (
      select 1 from public.correspondence c
      where c.id = correspondence_id
        and (
          (select public.is_mail_admin())
          or c.created_by = (select auth.uid())
          or c.assigned_to = (select auth.uid())
        )
    )
  );

drop policy if exists "Involved users can add events" on public.correspondence_events;
create policy "Involved users can add events"
  on public.correspondence_events for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and exists (
      select 1 from public.correspondence c
      where c.id = correspondence_id
        and (
          (select public.is_mail_admin())
          or c.created_by = (select auth.uid())
          or c.assigned_to = (select auth.uid())
        )
    )
  );
