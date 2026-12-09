begin;

create table if not exists public.mail_case_notifications (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null unique references public.mail_cases(id) on delete cascade,
  title text not null default 'حالة جديدة',
  description text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.mail_case_notification_reads (
  notification_id uuid not null references public.mail_case_notifications(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);

create index if not exists mail_case_notifications_created_at_idx
  on public.mail_case_notifications (created_at desc, id desc);
create index if not exists mail_case_notification_reads_user_idx
  on public.mail_case_notification_reads (user_id, notification_id);

alter table public.mail_case_notifications enable row level security;
alter table public.mail_case_notification_reads enable row level security;
revoke all on public.mail_case_notifications from anon, authenticated;
revoke all on public.mail_case_notification_reads from anon, authenticated;
grant select on public.mail_case_notifications to authenticated;
grant select on public.mail_case_notification_reads to authenticated;
grant all on public.mail_case_notifications to service_role;
grant all on public.mail_case_notification_reads to service_role;

drop policy if exists "Active employees can receive case notifications" on public.mail_case_notifications;
create policy "Active employees can receive case notifications"
  on public.mail_case_notifications for select to authenticated
  using ((select public.can_receive_mail_case_updates()));

drop policy if exists "Employees can read their notification receipts" on public.mail_case_notification_reads;
create policy "Employees can read their notification receipts"
  on public.mail_case_notification_reads for select to authenticated
  using (user_id = (select auth.uid()) and (select public.can_receive_mail_case_updates()));

create or replace function public.create_citizen_case_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.case_type = 'citizen_request' then
    insert into public.mail_case_notifications (case_id, title, description)
    values (new.id, 'حالة جديدة', 'تم رفع حالة جديدة من قبل المواطن: ' || coalesce(new.requester_name, ''))
    on conflict (case_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.create_citizen_case_notification() from public, anon, authenticated;
drop trigger if exists mail_cases_create_citizen_notification on public.mail_cases;
create trigger mail_cases_create_citizen_notification
  after insert on public.mail_cases
  for each row execute function public.create_citizen_case_notification();

insert into public.mail_case_notifications (case_id, title, description, created_at)
select id, 'حالة جديدة', 'تم رفع حالة جديدة من قبل المواطن: ' || coalesce(requester_name, ''), created_at
from public.mail_cases
where case_type = 'citizen_request' and status = 'pending'
on conflict (case_id) do nothing;

alter table public.mail_case_notifications replica identity full;
alter table public.mail_case_notification_reads replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mail_case_notifications') then
      alter publication supabase_realtime add table public.mail_case_notifications;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mail_case_notification_reads') then
      alter publication supabase_realtime add table public.mail_case_notification_reads;
    end if;
  end if;
end $$;

commit;
