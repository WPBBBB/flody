-- Run this migration in Supabase SQL Editor before enabling password recovery.
create table if not exists public.password_reset_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  phone text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  verified_at timestamptz,
  reset_token_hash text,
  reset_token_expires_at timestamptz,
  processing_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists password_reset_challenges_user_created_idx
  on public.password_reset_challenges (user_id, created_at desc);

alter table public.password_reset_challenges enable row level security;
-- No client policies: access is restricted to server routes using the Supabase secret key.

create index if not exists users_phone_lookup_idx on public.users (phone);
