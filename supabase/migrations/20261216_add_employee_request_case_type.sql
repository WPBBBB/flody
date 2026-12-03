alter table public.mail_cases
  drop constraint if exists mail_cases_case_type_check;

alter table public.mail_cases
  add constraint mail_cases_case_type_check
  check (case_type in ('incoming_outgoing', 'citizen_request', 'employee_request'));
