create or replace function public.can_receive_mail_case_updates()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users
    where id = (select auth.uid())
      and is_active = true
  );
$$;

revoke all on function public.can_receive_mail_case_updates() from public;
grant execute on function public.can_receive_mail_case_updates() to authenticated;

grant select on public.mail_cases to authenticated;
drop policy if exists "Active employees can receive mail case updates" on public.mail_cases;
create policy "Active employees can receive mail case updates"
on public.mail_cases for select to authenticated
using ((select public.can_receive_mail_case_updates()));

alter table public.mail_cases replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'mail_cases'
    ) then
    alter publication supabase_realtime add table public.mail_cases;
  end if;
end $$;
