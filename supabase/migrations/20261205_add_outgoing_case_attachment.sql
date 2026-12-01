alter table public.mail_cases
  add column if not exists outgoing_attachment_path text,
  add column if not exists outgoing_attachment_name text,
  add column if not exists outgoing_attachment_mime_type text,
  add column if not exists outgoing_attachment_size bigint;
