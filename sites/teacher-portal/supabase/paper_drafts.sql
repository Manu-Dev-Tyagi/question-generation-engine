-- Apply once as a named Supabase migration. Drafts are owner-only.
create table public.question_papers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  revision integer not null default 1 check (revision > 0),
  draft jsonb not null check (jsonb_typeof(draft) = 'object' and octet_length(draft::text) <= 1048576),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index question_papers_owner_updated on public.question_papers (owner_id, updated_at desc);
alter table public.question_papers enable row level security;
revoke all on public.question_papers from public, anon, authenticated;
grant select, insert, update on public.question_papers to authenticated;
create policy "paper_owner_select" on public.question_papers for select to authenticated
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
create policy "paper_owner_insert" on public.question_papers for insert to authenticated
  with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
create policy "paper_owner_update" on public.question_papers for update to authenticated
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true')
  with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
-- API writes filter on the revision atomically; direct Data API writes can bypass that predicate.
create function public.question_paper_revision() returns trigger language plpgsql
security invoker set search_path = '' as $$
begin
  if new.id <> old.id or new.owner_id <> old.owner_id or new.created_at <> old.created_at then
    raise exception 'Paper identity cannot change';
  end if;
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.question_paper_revision() from public, anon, authenticated;
create trigger question_paper_revision_before_update before update on public.question_papers
for each row execute function public.question_paper_revision();
