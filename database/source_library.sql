-- Apply after source_chunks_and_embeddings.sql. All functions run as caller and respect RLS.
alter table public.source_documents add column if not exists provenance text not null default 'unknown';
alter table public.source_documents add column if not exists source_url text;
alter table public.source_documents add constraint source_documents_provenance_check check (provenance in ('teacher_provided','web_extracted','ai_generated','unknown'));

create function public.ingest_source_library(
  document_title text, document_hash text, parser_version text, embedding_model text,
  source_provenance text, source_url text, chunks jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare new_source_id uuid; new_chunk_id uuid; chunk jsonb; position integer := 0;
begin
  if (select auth.uid()) is null then raise exception 'authentication required'; end if;
  if document_title is null or length(trim(document_title)) not between 1 and 200
    or document_hash is null or document_hash !~ '^[0-9a-f]{64}$' or parser_version is null or length(parser_version)>80
    or embedding_model is null or length(embedding_model)>200
    or source_provenance is null or source_provenance not in ('teacher_provided','web_extracted','ai_generated','unknown')
    or (source_url is not null and length(source_url)>2000)
    or chunks is null or jsonb_typeof(chunks) <> 'array' or jsonb_array_length(chunks) not between 1 and 50
  then raise exception 'invalid source'; end if;
  insert into public.source_documents(title,source_hash,parser_version,provenance,source_url)
    values(document_title,document_hash,parser_version,source_provenance,source_url)
    on conflict on constraint source_documents_owner_id_source_hash_parser_version_key do nothing returning id into new_source_id;
  if new_source_id is null then
    select id into new_source_id from public.source_documents where owner_id=(select auth.uid()) and source_hash=document_hash and source_documents.parser_version=ingest_source_library.parser_version;
    if new_source_id is null then raise exception 'source unavailable'; end if;
    return jsonb_build_object('source_id',new_source_id,'reused',true);
  end if;
  for chunk in select value from jsonb_array_elements(chunks) loop
    if jsonb_typeof(chunk)<>'object' or length(trim(coalesce(chunk->>'content',''))) not between 1 and 10000
      or jsonb_typeof(chunk->'embedding')<>'array' or jsonb_array_length(chunk->'embedding')<>384
    then raise exception 'invalid passage'; end if;
    insert into public.source_chunks(source_id,chunk_index,content,pdf_page,printed_page)
      values(new_source_id,position,chunk->>'content',nullif(chunk->>'pdf_page','')::integer,chunk->>'printed_page') returning id into new_chunk_id;
    insert into public.chunk_embeddings(chunk_id,model_id,embedding)
      values(new_chunk_id,embedding_model,(chunk->'embedding')::text::extensions.vector(384));
    position:=position+1;
  end loop;
  return jsonb_build_object('source_id',new_source_id,'reused',false);
end $$;
revoke all on function public.ingest_source_library(text,text,text,text,text,text,jsonb) from public,anon;
grant execute on function public.ingest_source_library(text,text,text,text,text,text,jsonb) to authenticated;

create function public.match_source_library(query_embedding extensions.vector(384),embedding_model text,source_ids uuid[] default null,match_count integer default 5)
returns table(chunk_id uuid,source_id uuid,title text,content text,provenance text,source_url text,pdf_page integer,printed_page text,similarity double precision)
language sql stable security invoker set search_path='' as $$
  select c.id,c.source_id,d.title,c.content,d.provenance,d.source_url,c.pdf_page,c.printed_page,
    1-(e.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.chunk_embeddings e
  join public.source_chunks c on c.id=e.chunk_id and c.owner_id=e.owner_id
  join public.source_documents d on d.id=c.source_id and d.owner_id=c.owner_id
  where e.owner_id=(select auth.uid()) and e.model_id=embedding_model
    and (source_ids is null or c.source_id=any(source_ids))
  order by e.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(coalesce(match_count,5),1),20)
$$;
revoke all on function public.match_source_library(extensions.vector,text,uuid[],integer) from public,anon;
grant execute on function public.match_source_library(extensions.vector,text,uuid[],integer) to authenticated;
