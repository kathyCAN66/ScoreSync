-- Storage inserts the object metadata row before it has populated metadata
-- such as mimetype and size. Keep the authorization/path checks in RLS, but
-- do not inspect metadata during this INSERT policy evaluation.
--
-- PDF MIME type and the 25 MB limit remain enforced by the private bucket's
-- configured allowed MIME types/file size limit, the browser preflight, and
-- the API's post-upload metadata verification before a file is registered.

drop policy if exists "piece pdf uploads are authorized" on storage.objects;
create policy "piece pdf uploads are authorized" on storage.objects for insert to authenticated with check (
  bucket_id = 'piece-pdfs'
  and array_length(storage.foldername(name), 1) = 4
  and (storage.foldername(name))[1] = 'pieces'
  and (storage.foldername(name))[4] = auth.uid()::text
  and (storage.foldername(name))[3] in ('conductor_score', 'musician_part')
  and lower(storage.extension(name)) = 'pdf'
  and public.can_manage_piece_file((storage.foldername(name))[2]::uuid, (storage.foldername(name))[3])
);
