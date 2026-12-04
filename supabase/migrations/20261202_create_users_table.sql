-- Run in Supabase SQL Editor. This creates the app-facing users table and
-- copies existing profile rows; Supabase Auth remains responsible for passwords.
do $$
begin
  create type public.account_role as enum ('admin', 'office_manager', 'data_entry', 'follower');
exception
  when duplicate_object then null;
end $$;

-- Keep the legacy profiles table available for installations that start from
-- this migration set on a clean Supabase project. The next migration normalizes
-- its role column, while current application accounts live in public.users.
create table if not exists public.profiles (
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
alter table public.profiles enable row level security;

create table if not exists public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  username text not null,
  phone text unique,
  role public.account_role not null default 'data_entry',
  office_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists users_username_lower_key
  on public.users (lower(username));

alter table public.users enable row level security;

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

drop policy if exists "Users can read their own record; admins can read all users" on public.users;
create policy "Users can read their own record; admins can read all users"
on public.users for select to authenticated
using (id = (select auth.uid()) or (select public.is_mail_admin()));

drop policy if exists "Admins can manage users" on public.users;
create policy "Admins can manage users"
on public.users for all to authenticated
using ((select public.is_mail_admin()))
with check ((select public.is_mail_admin()));

-- Keep existing rows if the old profiles table was already populated.
do $$
begin
  if to_regclass('public.profiles') is not null then
    execute 'alter table public.profiles add column if not exists username text';
    execute 'create unique index if not exists profiles_username_lower_key on public.profiles (lower(username)) where username is not null';
    execute $copy$
      insert into public.users (id, full_name, username, phone, role, office_name, is_active, created_at, updated_at)
      select id, full_name, coalesce(username, 'user-' || left(id::text, 8)), phone, role, office_name, is_active, created_at, updated_at
      from public.profiles
      on conflict (id) do nothing
    $copy$;
  end if;
end $$;
