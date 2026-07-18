-- Storage paths have five segments:
-- pieces/{piece-id}/{file-kind}/{uploader-id}/{filename}.pdf
-- The original policy used segment 6, producing an empty filename and rejecting
-- every otherwise-authorized metadata insert.

drop policy if exists "authorized users can record own files" on public.piece_files;
create policy "authorized users can record own files" on public.piece_files for insert with check (
  uploader_id = auth.uid()
  and public.can_manage_piece_file(piece_id, file_kind)
  and storage_path = 'pieces/' || piece_id::text || '/' || file_kind || '/' || auth.uid()::text || '/' || split_part(storage_path, '/', 5)
  and lower(right(storage_path, 4)) = '.pdf'
);
