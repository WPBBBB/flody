alter table public.mail_cases
  drop constraint if exists mail_cases_status_check;

alter table public.mail_cases
  add constraint mail_cases_status_check
  check (status in ('pending', 'approved', 'rejected', 'in_progress', 'completed'));
