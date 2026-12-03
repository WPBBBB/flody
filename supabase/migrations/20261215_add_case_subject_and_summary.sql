alter table public.mail_cases
  add column if not exists subject text not null default '',
  add column if not exists request_summary text not null default '';

update public.mail_cases
set subject = coalesce(nullif(subject, ''), left(request_details, 200)),
    request_summary = coalesce(nullif(request_summary, ''), request_details)
where subject = '' or request_summary = '';
