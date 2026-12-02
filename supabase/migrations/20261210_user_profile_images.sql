alter table public.users
  add column if not exists profile_image_path text;

insert into storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
values ('profile-avatars', 'profile-avatars', false, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'], 2097152)
on conflict (id) do update
set public = false,
    allowed_mime_types = excluded.allowed_mime_types,
    file_size_limit = excluded.file_size_limit;
