-- Applied to the POC project. Bootstrap the first administrator separately using a trusted database operator.
create table public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin')),
  created_at timestamptz not null default now()
);
alter table public.user_roles enable row level security;
revoke all on public.user_roles from public, anon, authenticated;
grant select on public.user_roles to authenticated;
create policy user_reads_own_role on public.user_roles
  for select to authenticated using (user_id = (select auth.uid()));
