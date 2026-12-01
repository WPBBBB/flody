alter table public.mail_cases
  add column if not exists request_attachments jsonb not null default '[]'::jsonb,
  add column if not exists incoming_books jsonb not null default '[]'::jsonb,
  add column if not exists outgoing_books jsonb not null default '[]'::jsonb;

-- Preserve files and book metadata from cases created before multi-file support.
update public.mail_cases
set request_attachments = case
      when attachment_path is null then '[]'::jsonb
      else jsonb_build_array(jsonb_build_object(
        'id', 'legacy-request', 'path', attachment_path, 'name', attachment_name,
        'mime_type', attachment_mime_type, 'size', attachment_size
      ))
    end,
    incoming_books = jsonb_build_array(jsonb_build_object(
      'id', 'legacy-incoming', 'number', incoming_number, 'date', incoming_date::text, 'attachments', '[]'::jsonb
    )),
    outgoing_books = jsonb_build_array(jsonb_build_object(
      'id', 'legacy-outgoing', 'number', outgoing_number, 'date', outgoing_date::text,
      'attachments', jsonb_build_array(jsonb_build_object(
        'id', 'legacy-outgoing-file', 'path', outgoing_attachment_path, 'name', outgoing_attachment_name,
        'mime_type', outgoing_attachment_mime_type, 'size', outgoing_attachment_size
      ))
    ))
where request_attachments = '[]'::jsonb and incoming_books = '[]'::jsonb and outgoing_books = '[]'::jsonb;
