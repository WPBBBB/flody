begin;

create table if not exists public.mail_cases (
  id uuid primary key default gen_random_uuid(),
  case_number text not null unique,
  case_type text not null check (case_type in ('incoming_outgoing')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'in_progress', 'completed')),
  requester_name text not null,
  requester_phone text not null,
  incoming_number text not null,
  incoming_date date not null,
  outgoing_number text not null,
  outgoing_date date not null,
  attachment_path text not null,
  attachment_name text not null,
  attachment_mime_type text not null,
  attachment_size bigint not null check (attachment_size > 0),
  outgoing_attachment_path text not null,
  outgoing_attachment_name text not null,
  outgoing_attachment_mime_type text not null,
  outgoing_attachment_size bigint not null check (outgoing_attachment_size > 0),
  request_attachments jsonb not null default '[]'::jsonb,
  incoming_books jsonb not null default '[]'::jsonb,
  outgoing_books jsonb not null default '[]'::jsonb,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create index if not exists mail_cases_created_at_idx on public.mail_cases (created_at desc);
create index if not exists mail_cases_status_idx on public.mail_cases (status);
alter table public.mail_cases enable row level security;

insert into storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
values ('mail-case-attachments', 'mail-case-attachments', false, null, null)
on conflict (id) do update
set public = false, allowed_mime_types = null, file_size_limit = null;

commit;
