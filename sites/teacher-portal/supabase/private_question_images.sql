-- Applied as migration private_question_images to the existing Supabase project.
-- Private by default; owner paths are <auth.uid()>/<random UUID>.png.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('question-images', 'question-images', false, 5242880, array['image/png'])
on conflict (id) do nothing;

create policy "question_images_owner_read" on storage.objects
for select to authenticated
using (bucket_id = 'question-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "question_images_owner_insert" on storage.objects
for insert to authenticated
with check (bucket_id = 'question-images' and (storage.foldername(name))[1] = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.png$');

-- Applied separately as migration question_images_owner_delete.
create policy "question_images_owner_delete" on storage.objects
for delete to authenticated
using (bucket_id = 'question-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
