create extension if not exists pg_trgm with schema extensions;
set search_path = public, extensions;

create index if not exists mail_cases_requester_name_trgm_idx
  on public.mail_cases using gin (requester_name gin_trgm_ops);
create index if not exists mail_cases_requester_phone_trgm_idx
  on public.mail_cases using gin (requester_phone gin_trgm_ops);
create index if not exists mail_cases_case_number_trgm_idx
  on public.mail_cases using gin (case_number gin_trgm_ops);
create index if not exists users_full_name_trgm_idx
  on public.users using gin (full_name gin_trgm_ops);
create index if not exists users_username_trgm_idx
  on public.users using gin (username gin_trgm_ops);
create index if not exists users_phone_trgm_idx
  on public.users using gin (phone gin_trgm_ops);
create index if not exists users_created_at_idx
  on public.users (created_at desc, id desc);
