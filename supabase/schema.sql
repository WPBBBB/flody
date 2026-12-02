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
  case_type text not null check (case_type in ('incoming_outgoing')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'in_progress', 'completed')),
  requester_name text not null,
  requester_phone text not null,
  request_details text not null default '',
  incoming_number text not null,
  incoming_date date not null,
  outgoing_number text not null,
  outgoing_date date not null,
  attachment_path text not null,
  attachment_name text not null,
  attachment_mime_type text not null,
  attachment_size bigint not null check (attachment_size > 0),
  outgoing_attachment_path text not null,
  outgoing_attachment_name text not null,
  outgoing_attachment_mime_type text not null,
  outgoing_attachment_size bigint not null check (outgoing_attachment_size > 0),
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

create index correspondence_direction_status_idx on public.correspondence (direction, status);
create index correspondence_created_at_idx on public.correspondence (created_at desc);
create index correspondence_assigned_to_idx on public.correspondence (assigned_to);
create index correspondence_events_parent_idx on public.correspondence_events (correspondence_id, created_at desc);
create index mail_cases_created_at_idx on public.mail_cases (created_at desc);
create index mail_cases_status_idx on public.mail_cases (status);
create index mail_cases_requester_name_trgm_idx on public.mail_cases using gin (requester_name gin_trgm_ops);
create index mail_cases_requester_phone_trgm_idx on public.mail_cases using gin (requester_phone gin_trgm_ops);
create index mail_cases_case_number_trgm_idx on public.mail_cases using gin (case_number gin_trgm_ops);
create index mail_case_attachments_case_category_idx on public.mail_case_attachments (case_id, category, created_at, id);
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

alter table public.profiles enable row level security;
alter table public.users enable row level security;
alter table public.correspondence enable row level security;
alter table public.correspondence_events enable row level security;
alter table public.mail_cases enable row level security;
alter table public.mail_case_attachments enable row level security;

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
