-- Supabase Storage completes an upload with INSERT ... RETURNING. At that
-- point the object exists but the API has not yet inserted its public.piece_files
-- metadata row, so the normal metadata-based read policy cannot authorize the
-- RETURNING read reliably. Allow only the JWT owner to read that transient,
-- unregistered object. The existing INSERT policy still controls who can create
-- it and enforces bucket, path, role, PDF type, and size.

drop policy if exists "uploaders can read newly uploaded piece pdfs" on storage.objects;
create policy "uploaders can read newly uploaded piece pdfs"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'piece-pdfs'
    and owner_id = (select auth.uid()::text)
    and not exists (
      select 1
      from public.piece_files pf
      where pf.storage_path = storage.objects.name
    )
  );
