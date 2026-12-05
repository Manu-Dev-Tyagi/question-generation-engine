-- Route all authenticated updates through an owner-checked atomic compare-and-swap.
revoke update on public.question_papers from authenticated;
create function public.update_question_paper(p_id uuid, p_expected_revision integer, p_draft jsonb)
returns setof public.question_papers
language sql security definer set search_path = ''
as $$
  update public.question_papers
  set draft = p_draft
  where id = p_id
    and owner_id = (select auth.uid())
    and coalesce((select auth.jwt()->>'is_anonymous'), 'false') <> 'true'
    and revision = p_expected_revision
  returning *;
$$;
revoke all on function public.update_question_paper(uuid, integer, jsonb) from public, anon;
grant execute on function public.update_question_paper(uuid, integer, jsonb) to authenticated;
