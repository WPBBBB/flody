-- Citizen sign-in and submissions. Run in Supabase SQL Editor before enabling the portal.
alter table public.mail_cases
  add column if not exists concerned_entity text not null default '';

alter table public.mail_cases drop constraint if exists mail_cases_case_type_check;
alter table public.mail_cases
  add constraint mail_cases_case_type_check check (case_type in ('incoming_outgoing', 'citizen_request'));

alter table public.mail_cases
  alter column incoming_number drop not null,
  alter column incoming_date drop not null,
  alter column outgoing_number drop not null,
  alter column outgoing_date drop not null,
  alter column attachment_path drop not null,
  alter column attachment_name drop not null,
  alter column attachment_mime_type drop not null,
  alter column attachment_size drop not null,
  alter column outgoing_attachment_path drop not null,
  alter column outgoing_attachment_name drop not null,
  alter column outgoing_attachment_mime_type drop not null,
  alter column outgoing_attachment_size drop not null;

create table if not exists public.citizen_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  phone text not null unique,
  governorate text not null,
  district text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists citizen_profiles_phone_idx on public.citizen_profiles (phone);
alter table public.citizen_profiles enable row level security;

create table if not exists public.citizen_auth_challenges (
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

create index if not exists citizen_auth_challenges_phone_created_idx
  on public.citizen_auth_challenges (phone, created_at desc);
alter table public.citizen_auth_challenges enable row level security;

create index if not exists mail_cases_citizen_created_idx
  on public.mail_cases (created_by, created_at desc)
  where case_type = 'citizen_request';
