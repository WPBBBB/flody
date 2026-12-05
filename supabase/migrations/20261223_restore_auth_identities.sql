-- Full application backups contain public user/profile rows, but Supabase Auth
-- identities are not exportable through the Data API. Recreate matching Auth
-- rows before restoring the public tables so their foreign keys remain valid.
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

  -- Preserve original IDs so references in cases and event history remain intact.
  with candidates as (
    select nullif(row_data ->> 'id', '')::uuid as id,
      coalesce(row_data ->> 'full_name', '') as full_name,
      coalesce(row_data ->> 'username', '') as username,
      null::text as phone, 1 as priority
    from jsonb_array_elements(coalesce(p_tables -> 'profiles', '[]'::jsonb)) as profile_row(row_data)
    union all
    select nullif(row_data ->> 'id', '')::uuid,
      coalesce(row_data ->> 'full_name', ''),
      coalesce(row_data ->> 'username', ''),
      null::text, 2
    from jsonb_array_elements(coalesce(p_tables -> 'users', '[]'::jsonb)) as user_row(row_data)
    union all
    select nullif(row_data ->> 'user_id', '')::uuid,
      coalesce(row_data ->> 'full_name', ''),
      '', nullif(row_data ->> 'phone', ''), 3
    from jsonb_array_elements(coalesce(p_tables -> 'citizen_profiles', '[]'::jsonb)) as citizen_row(row_data)
  ), identity_rows as (
    select distinct on (id) id, full_name, username, phone
    from candidates
    where id is not null
    order by id, priority desc
  )
  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    phone, phone_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  )
  select id,
    'authenticated',
    'authenticated',
    'flody-' || id::text || '@accounts.flody.invalid',
    extensions.crypt(
      case when username = '1' then '11111111' else pg_catalog.gen_random_uuid()::text end,
      extensions.gen_salt('bf')
    ),
    now(),
    phone,
    case when phone is null then null else now() end,
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object('full_name', full_name, 'username', username),
    now(), now()
  from identity_rows
  on conflict (id) do nothing;

  -- Email identities allow the restored employee accounts to sign in.
  insert into auth.identities (
    provider_id, user_id, identity_data, provider, created_at, updated_at
  )
  select users.email,
    users.id,
    jsonb_build_object('sub', users.id::text, 'email', users.email, 'email_verified', true),
    'email', now(), now()
  from auth.users users
  where users.email like 'flody-%@accounts.flody.invalid'
    and exists (
      select 1 from jsonb_array_elements(coalesce(p_tables -> 'users', '[]'::jsonb)) as archived(row_data)
      where nullif(archived.row_data ->> 'id', '')::uuid = users.id
    )
  on conflict (provider, provider_id) do nothing;

  insert into auth.identities (
    provider_id, user_id, identity_data, provider, created_at, updated_at
  )
  select users.phone,
    users.id,
    jsonb_build_object('sub', users.id::text, 'phone', users.phone, 'phone_verified', true),
    'phone', now(), now()
  from auth.users users
  where users.phone is not null
    and exists (
      select 1 from jsonb_array_elements(coalesce(p_tables -> 'citizen_profiles', '[]'::jsonb)) as citizen(row_data)
      where nullif(citizen.row_data ->> 'user_id', '')::uuid = users.id
    )
  on conflict (provider, provider_id) do nothing;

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
