-- Applied to the POC Supabase project as migration 20261203092022.
-- Review before applying to another database.
create extension if not exists vector with schema extensions;

create table public.source_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  title text not null check (length(trim(title)) > 0),
  source_hash text not null,
  parser_version text not null,
  created_at timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, source_hash, parser_version)
);
create table public.source_chunks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  source_id uuid not null,
  chunk_index integer not null check (chunk_index >= 0),
  content text not null check (length(trim(content)) > 0),
  pdf_page integer check (pdf_page > 0),
  printed_page text,
  created_at timestamptz not null default now(),
  unique (owner_id, id),
  unique (source_id, chunk_index),
  foreign key (owner_id, source_id) references public.source_documents(owner_id, id) on delete cascade
);
create table public.chunk_embeddings (
  owner_id uuid not null default auth.uid() references auth.users(id),
  chunk_id uuid not null,
  model_id text not null check (length(trim(model_id)) > 0),
  embedding extensions.vector(384) not null,
  created_at timestamptz not null default now(),
  primary key (chunk_id, model_id),
  foreign key (owner_id, chunk_id) references public.source_chunks(owner_id, id) on delete cascade
);
create index source_chunks_owner_source_idx on public.source_chunks(owner_id, source_id);
create index chunk_embeddings_owner_model_idx on public.chunk_embeddings(owner_id, model_id);
alter table public.source_documents enable row level security;
alter table public.source_chunks enable row level security;
alter table public.chunk_embeddings enable row level security;
revoke all on public.source_documents, public.source_chunks, public.chunk_embeddings from anon, authenticated;
grant select, insert, update, delete on public.source_documents, public.source_chunks, public.chunk_embeddings to authenticated;
create policy source_owner on public.source_documents for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy chunk_owner on public.source_chunks for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy embedding_owner on public.chunk_embeddings for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create function public.match_source_chunks(query_embedding extensions.vector(384), embedding_model text, match_count integer default 5)
returns table (chunk_id uuid, source_id uuid, content text, pdf_page integer, printed_page text, similarity double precision)
language sql stable security invoker set search_path = ''
as $$
  select c.id, c.source_id, c.content, c.pdf_page, c.printed_page,
         1 - (e.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.chunk_embeddings e
  join public.source_chunks c on c.id = e.chunk_id and c.owner_id = e.owner_id
  where e.model_id = embedding_model and (select auth.uid()) = e.owner_id
  order by e.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(coalesce(match_count, 5), 1), 20);
$$;
revoke execute on function public.match_source_chunks(extensions.vector, text, integer) from public, anon;
grant execute on function public.match_source_chunks(extensions.vector, text, integer) to authenticated;