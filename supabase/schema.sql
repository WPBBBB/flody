-- Starter schema for Supabase. Review roles and access policies with the department
-- before adding real correspondence or enabling production authentication.

create extension if not exists pg_trgm with schema extensions;
set search_path = public, extensions;

create type public.account_role as enum ('admin', 'office_manager', 'data_entry', 'follower');
create type public.correspondence_direction as enum ('incoming', 'outgoing');
create type public.correspondence_status as enum ('registered', 'in_progress', 'awaiting_reply', 'completed', 'archived');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  username text,
  phone text unique,
  role public.account_role not null default 'data_entry',
  office_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Application-facing employee directory. Supabase Auth remains the password store.
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  username text not null,
  phone text unique,
  role public.account_role not null default 'data_entry',
  office_name text,
  profile_image_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.correspondence (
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

create table public.correspondence_events (
  id uuid primary key default gen_random_uuid(),
  correspondence_id uuid not null references public.correspondence (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  event_type text not null,
  note text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.mail_cases (
  id uuid primary key default gen_random_uuid(),
  case_number text not null unique,
  case_type text not null check (case_type in ('incoming_outgoing', 'citizen_request', 'employee_request')),
  status text not null default 'pending' check (status in ('pending', 'postponed', 'approved', 'rejected', 'in_progress', 'completed')),
  requester_name text not null,
  requester_phone text not null,
  subject text not null default '',
  request_summary text not null default '',
  request_details text not null default '',
  concerned_entity text not null default '',
  incoming_number text,
  incoming_date date,
  outgoing_number text,
  outgoing_date date,
  attachment_path text,
  attachment_name text,
  attachment_mime_type text,
  attachment_size bigint check (attachment_size > 0),
  outgoing_attachment_path text,
  outgoing_attachment_name text,
  outgoing_attachment_mime_type text,
  outgoing_attachment_size bigint check (outgoing_attachment_size > 0),
  request_attachments jsonb not null default '[]'::jsonb,
  incoming_books jsonb not null default '[]'::jsonb,
  outgoing_books jsonb not null default '[]'::jsonb,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.mail_case_attachments (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.mail_cases(id) on delete cascade,
  category text not null check (category in ('request', 'incoming', 'outgoing')),
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null check (size_bytes > 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.mail_case_events (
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

create table public.mail_case_notifications (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null unique references public.mail_cases(id) on delete cascade,
  title text not null default 'حالة جديدة',
  description text not null,
  created_at timestamptz not null default now()
);

create table public.mail_case_notification_reads (
  notification_id uuid not null references public.mail_case_notifications(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);

create table public.citizen_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  phone text not null unique,
  governorate text not null,
  district text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.citizen_auth_challenges (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  action text not null check (action in ('login', 'signup')),
  user_id uuid references auth.users (id) on delete cascade,
  signup_data jsonb,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  verified_at timestamptz,
  processing_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((action = 'login' and user_id is not null) or (action = 'signup' and signup_data is not null))
);

create index correspondence_direction_status_idx on public.correspondence (direction, status);
create index correspondence_created_at_idx on public.correspondence (created_at desc);
create index correspondence_assigned_to_idx on public.correspondence (assigned_to);
create index correspondence_events_parent_idx on public.correspondence_events (correspondence_id, created_at desc);
create index mail_cases_created_at_idx on public.mail_cases (created_at desc);
create index mail_cases_citizen_created_idx on public.mail_cases (created_by, created_at desc) where case_type = 'citizen_request';
create index citizen_profiles_phone_idx on public.citizen_profiles (phone);
create index citizen_auth_challenges_phone_created_idx on public.citizen_auth_challenges (phone, created_at desc);
create index mail_cases_status_idx on public.mail_cases (status);
create index mail_cases_requester_name_trgm_idx on public.mail_cases using gin (requester_name gin_trgm_ops);
create index mail_cases_requester_phone_trgm_idx on public.mail_cases using gin (requester_phone gin_trgm_ops);
create index mail_cases_case_number_trgm_idx on public.mail_cases using gin (case_number gin_trgm_ops);
create index mail_case_attachments_case_category_idx on public.mail_case_attachments (case_id, category, created_at, id);
create index mail_case_events_case_created_idx on public.mail_case_events (case_id, created_at, id);
create index mail_case_notifications_created_at_idx on public.mail_case_notifications (created_at desc, id desc);
create index mail_case_notification_reads_user_idx on public.mail_case_notification_reads (user_id, notification_id);
create index users_full_name_trgm_idx on public.users using gin (full_name gin_trgm_ops);
create index users_username_trgm_idx on public.users using gin (username gin_trgm_ops);
create index users_phone_trgm_idx on public.users using gin (phone gin_trgm_ops);
create index users_created_at_idx on public.users (created_at desc, id desc);
create unique index if not exists profiles_username_lower_key on public.profiles (lower(username)) where username is not null;
create unique index if not exists users_username_lower_key on public.users (lower(username));

-- SECURITY DEFINER avoids recursive profile RLS lookups in administrator policies.
create or replace function public.is_mail_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.users
    where id = (select auth.uid()) and role = 'admin' and is_active = true
  );
$$;

create or replace function public.can_receive_mail_case_updates()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.users
    where id = (select auth.uid()) and is_active = true
  );
$$;
revoke all on function public.can_receive_mail_case_updates() from public;

alter table public.profiles enable row level security;
alter table public.users enable row level security;
alter table public.correspondence enable row level security;
alter table public.correspondence_events enable row level security;
alter table public.mail_cases enable row level security;
alter table public.mail_case_attachments enable row level security;
alter table public.mail_case_events enable row level security;
alter table public.mail_case_notifications enable row level security;
alter table public.mail_case_notification_reads enable row level security;
alter table public.citizen_profiles enable row level security;
alter table public.citizen_auth_challenges enable row level security;
alter table public.mail_cases replica identity full;
revoke all on public.mail_case_events from anon, authenticated;
grant all on public.mail_case_events to service_role;
revoke all on public.mail_case_notifications from anon, authenticated;
revoke all on public.mail_case_notification_reads from anon, authenticated;
grant select on public.mail_case_notifications to authenticated;
grant select on public.mail_case_notification_reads to authenticated;
grant all on public.mail_case_notifications to service_role;
grant all on public.mail_case_notification_reads to service_role;

create or replace function public.create_citizen_case_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.case_type = 'citizen_request' then
    insert into public.mail_case_notifications (case_id, title, description)
    values (new.id, 'حالة جديدة', 'تم رفع حالة جديدة من قبل المواطن: ' || coalesce(new.requester_name, ''))
    on conflict (case_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.create_citizen_case_notification() from public, anon, authenticated;
create trigger mail_cases_create_citizen_notification
  after insert on public.mail_cases
  for each row execute function public.create_citizen_case_notification();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'mail_cases'
    ) then
    alter publication supabase_realtime add table public.mail_cases;
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'mail_case_notifications'
    ) then
    alter publication supabase_realtime add table public.mail_case_notifications;
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'mail_case_notification_reads'
    ) then
    alter publication supabase_realtime add table public.mail_case_notification_reads;
  end if;
end $$;

insert into storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
values ('mail-case-attachments', 'mail-case-attachments', false, null, null)
on conflict (id) do update
set public = false, allowed_mime_types = null, file_size_limit = null;

create policy "Users can read their profile; admins can read all profiles"
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.is_mail_admin()));

create policy "Admins can manage profiles"
on public.profiles for all to authenticated
using ((select public.is_mail_admin()))
with check ((select public.is_mail_admin()));

create policy "Users can read their own record; admins can read all users"
on public.users for select to authenticated
using (id = (select auth.uid()) or (select public.is_mail_admin()));

create policy "Admins can manage users"
on public.users for all to authenticated
using ((select public.is_mail_admin()))
with check ((select public.is_mail_admin()));

grant execute on function public.can_receive_mail_case_updates() to authenticated;
grant select on public.mail_cases to authenticated;
create policy "Active employees can receive mail case updates"
on public.mail_cases for select to authenticated
using ((select public.can_receive_mail_case_updates()));

create policy "Active employees can receive case notifications"
on public.mail_case_notifications for select to authenticated
using ((select public.can_receive_mail_case_updates()));

create policy "Employees can read their notification receipts"
on public.mail_case_notification_reads for select to authenticated
using (user_id = (select auth.uid()) and (select public.can_receive_mail_case_updates()));

create policy "Users can read assigned or created correspondence"
on public.correspondence for select to authenticated
using (
  (select public.is_mail_admin())
  or created_by = (select auth.uid())
  or assigned_to = (select auth.uid())
);

create policy "Authenticated users can register correspondence"
on public.correspondence for insert to authenticated
with check (created_by = (select auth.uid()));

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
