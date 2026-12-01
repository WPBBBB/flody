begin;

-- Move role columns to text so legacy enum values can be replaced safely.
alter table public.profiles alter column role drop default;
alter table public.profiles alter column role type text using role::text;
alter table public.users alter column role drop default;
alter table public.users alter column role type text using role::text;

update public.profiles
set role = case role
  when 'director' then 'office_manager'
  when 'employee' then 'data_entry'
  else role
end;

update public.users
set role = case role
  when 'director' then 'office_manager'
  when 'employee' then 'data_entry'
  else role
end;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('admin', 'office_manager', 'data_entry', 'follower'));
alter table public.profiles alter column role set default 'data_entry';

alter table public.users
  add constraint users_role_check
  check (role in ('admin', 'office_manager', 'data_entry', 'follower'));
alter table public.users alter column role set default 'data_entry';

drop type public.account_role;

commit;
