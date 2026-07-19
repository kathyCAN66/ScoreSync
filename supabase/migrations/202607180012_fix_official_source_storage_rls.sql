-- Storage creates the row before `metadata` (mimetype and size) is fully
-- populated. The first official-source policy checked those fields during the
-- INSERT, which rejected a valid director upload before either official
-- metadata table could be written. API post-upload verification still checks
-- PDF type, size, and page count before registering an official source.

drop policy if exists "official score and part uploads are authorized" on storage.objects;
create policy "official score and part uploads are authorized"
  on storage.objects for insert to authenticated with check (
    bucket_id = 'piece-pdfs'
    and array_length(storage.foldername(name), 1) = 4
    and (storage.foldername(name))[1] = 'pieces'
    and (storage.foldername(name))[3] in ('official_conductor', 'official_part')
    and (storage.foldername(name))[4] = auth.uid()::text
    and lower(storage.extension(name)) = 'pdf'
    and public.can_manage_official_piece_sources((storage.foldername(name))[2]::uuid)
  );

-- An upload uses INSERT ... RETURNING before the API can create its metadata
-- row. Keep that short-lived read limited to the uploader and valid ScoreSync
-- paths. Once metadata exists, the regular per-source policies take over.
drop policy if exists "uploaders can read newly uploaded piece pdfs" on storage.objects;
create policy "uploaders can read newly uploaded piece pdfs"
  on storage.objects for select to authenticated using (
    bucket_id = 'piece-pdfs'
    and owner_id = (select auth.uid()::text)
    and array_length(storage.foldername(name), 1) = 4
    and (storage.foldername(name))[1] = 'pieces'
    and (storage.foldername(name))[4] = auth.uid()::text
    and (storage.foldername(name))[3] in ('conductor_score', 'musician_part', 'official_conductor', 'official_part')
    and not exists (select 1 from public.piece_files pf where pf.storage_path = storage.objects.name)
    and not exists (select 1 from public.official_conductor_scores cs where cs.storage_path = storage.objects.name)
    and not exists (select 1 from public.official_piece_parts op where op.storage_path = storage.objects.name)
  );
