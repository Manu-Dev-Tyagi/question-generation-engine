-- Ingest one source and its already-computed embeddings atomically.
-- The invoking authenticated user owns every inserted row through RLS.
create function public.ingest_source(
  document_title text,
  document_hash text,
  parser_version text,
  embedding_model text,
  chunks jsonb
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  new_source_id uuid;
  new_chunk_id uuid;
  chunk jsonb;
  position integer := 0;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required';
  end if;
  if length(trim(document_title)) = 0 or length(trim(document_hash)) = 0
     or length(trim(parser_version)) = 0 or length(trim(embedding_model)) = 0
     or document_title is null or document_hash is null or parser_version is null or embedding_model is null then
    raise exception 'source metadata is required';
  end if;
  if chunks is null or jsonb_typeof(chunks) <> 'array' then
    raise exception 'chunks must be an array';
  end if;
  if jsonb_array_length(chunks) not between 1 and 50 then
    raise exception 'provide between 1 and 50 chunks';
  end if;
  insert into public.source_documents(title, source_hash, parser_version)
    values (document_title, document_hash, parser_version) returning id into new_source_id;
  for chunk in select value from jsonb_array_elements(chunks) loop
    if jsonb_typeof(chunk) <> 'object' or length(trim(coalesce(chunk->>'content', ''))) not between 1 and 10000
       or jsonb_typeof(chunk->'embedding') <> 'array' or jsonb_array_length(chunk->'embedding') <> 384 then
      raise exception 'invalid chunk or embedding';
    end if;
    insert into public.source_chunks(source_id, chunk_index, content, pdf_page, printed_page)
      values (new_source_id, position, chunk->>'content', (chunk->>'pdf_page')::integer, chunk->>'printed_page')
      returning id into new_chunk_id;
    insert into public.chunk_embeddings(chunk_id, model_id, embedding)
      values (new_chunk_id, embedding_model, (chunk->'embedding')::text::extensions.vector(384));
    position := position + 1;
  end loop;
  return new_source_id;
end;
$$;
revoke all on function public.ingest_source(text, text, text, text, jsonb) from public, anon;
grant execute on function public.ingest_source(text, text, text, text, jsonb) to authenticated;
