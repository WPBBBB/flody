alter table public.mail_cases
  add column if not exists request_details text not null default '',
  add column if not exists request_attachments jsonb not null default '[]'::jsonb,
  add column if not exists incoming_books jsonb not null default '[]'::jsonb,
  add column if not exists outgoing_books jsonb not null default '[]'::jsonb;

create table if not exists public.mail_case_attachments (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.mail_cases(id) on delete cascade,
  category text not null check (category in ('request', 'incoming', 'outgoing')),
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null check (size_bytes > 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists mail_case_attachments_case_category_idx
  on public.mail_case_attachments (case_id, category, created_at, id);

alter table public.mail_case_attachments enable row level security;

-- Backfill the earlier JSON attachment model, or the original single-file columns.
insert into public.mail_case_attachments (case_id, category, storage_path, file_name, mime_type, size_bytes, created_by)
select c.id, entry.category, entry.file->>'path', coalesce(entry.file->>'name', 'attachment'),
       coalesce(entry.file->>'mime_type', 'application/octet-stream'),
       greatest(coalesce((entry.file->>'size')::bigint, 1), 1), c.created_by
from public.mail_cases c
cross join lateral (
  select 'request'::text as category, f as file
  from jsonb_array_elements(case when jsonb_typeof(c.request_attachments) = 'array' then c.request_attachments else '[]'::jsonb end) f
  union all
  select 'incoming', f
  from jsonb_array_elements(case when jsonb_typeof(c.incoming_books) = 'array' then c.incoming_books else '[]'::jsonb end) b
  cross join lateral jsonb_array_elements(case when jsonb_typeof(b->'attachments') = 'array' then b->'attachments' else '[]'::jsonb end) f
  union all
  select 'outgoing', f
  from jsonb_array_elements(case when jsonb_typeof(c.outgoing_books) = 'array' then c.outgoing_books else '[]'::jsonb end) b
  cross join lateral jsonb_array_elements(case when jsonb_typeof(b->'attachments') = 'array' then b->'attachments' else '[]'::jsonb end) f
) entry
where entry.file->>'path' is not null
on conflict (storage_path) do nothing;

insert into public.mail_case_attachments (case_id, category, storage_path, file_name, mime_type, size_bytes, created_by)
select id, 'request', attachment_path, attachment_name, attachment_mime_type,
       greatest(attachment_size, 1), created_by
from public.mail_cases c
where attachment_path is not null and not exists (
  select 1 from public.mail_case_attachments a where a.storage_path = c.attachment_path
)
on conflict (storage_path) do nothing;

insert into public.mail_case_attachments (case_id, category, storage_path, file_name, mime_type, size_bytes, created_by)
select id, 'outgoing', outgoing_attachment_path, outgoing_attachment_name, outgoing_attachment_mime_type,
       greatest(outgoing_attachment_size, 1), created_by
from public.mail_cases c
where outgoing_attachment_path is not null and not exists (
  select 1 from public.mail_case_attachments a where a.storage_path = c.outgoing_attachment_path
)
on conflict (storage_path) do nothing;

