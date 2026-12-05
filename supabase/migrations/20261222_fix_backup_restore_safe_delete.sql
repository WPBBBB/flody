-- Some Supabase/Postgres installations enable safe-update checks that reject
-- unqualified DELETE statements. Keep the full-table restore behavior while
-- making the predicate explicit; the procedure remains service-role only.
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
