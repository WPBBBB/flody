-- Store the citizen-provided destination office on every mail case.
alter table public.mail_cases
  add column if not exists concerned_entity text not null default '';
