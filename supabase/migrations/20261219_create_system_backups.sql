create table if not exists public.system_backups (
  id uuid primary key default gen_random_uuid(),
  backup_type text not null check (backup_type in ('manual', 'automatic')),
  object_path text not null unique,
  size_bytes bigint not null check (size_bytes > 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.system_backup_settings (
  id boolean primary key default true check (id),
  automatic_enabled boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.system_backup_settings (id, automatic_enabled)
values (true, false)
on conflict (id) do nothing;

alter table public.system_backups enable row level security;
alter table public.system_backup_settings enable row level security;
revoke all on public.system_backups, public.system_backup_settings from anon, authenticated;
grant all on public.system_backups, public.system_backup_settings to service_role;

insert into storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
values ('system-backups', 'system-backups', false, array['application/octet-stream'], null)
on conflict (id) do update set public = false, allowed_mime_types = array['application/octet-stream'], file_size_limit = null;

-- Atomic data replacement; only the service role may invoke this function.
create or replace function public.restore_flody_backup(p_tables jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table text;
  v_delete_order text[] := array[
    'correspondence_events', 'mail_case_events', 'mail_case_attachments',
    'correspondence', 'mail_cases', 'citizen_profiles', 'users', 'profiles'
  ];
  v_insert_order text[] := array[
    'profiles', 'users', 'citizen_profiles', 'mail_cases',
    'mail_case_attachments', 'mail_case_events', 'correspondence', 'correspondence_events'
  ];
  v_allowed text[] := array[
    'profiles', 'users', 'correspondence', 'correspondence_events',
    'mail_cases', 'mail_case_attachments', 'mail_case_events', 'citizen_profiles'
  ];
begin
  if jsonb_typeof(p_tables) <> 'object' then
    raise exception 'Invalid backup table payload';
  end if;
  foreach v_table in array v_allowed loop
    if p_tables ? v_table and jsonb_typeof(p_tables -> v_table) <> 'array' then
      raise exception 'Invalid rows for table %', v_table;
    end if;
  end loop;
  foreach v_table in array v_delete_order loop
    execute format('delete from public.%I where true', v_table);
  end loop;
  foreach v_table in array v_insert_order loop
    if p_tables ? v_table then
      execute format(
        'insert into public.%I select * from jsonb_populate_recordset(null::public.%I, $1)',
        v_table, v_table
      ) using p_tables -> v_table;
    end if;
  end loop;
end;
$$;

revoke all on function public.restore_flody_backup(jsonb) from public, anon, authenticated;
grant execute on function public.restore_flody_backup(jsonb) to service_role;
