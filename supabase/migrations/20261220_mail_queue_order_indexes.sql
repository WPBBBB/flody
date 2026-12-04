-- Keep the active inbox queues ordered without scanning archived/completed mail.
create index if not exists mail_cases_inbox_queue_order_idx
  on public.mail_cases (created_at asc, id asc)
  where status in ('pending', 'postponed');

create index if not exists mail_cases_office_queue_order_idx
  on public.mail_cases (created_at asc, id asc)
  where status in ('approved', 'in_progress');
