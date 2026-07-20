-- Permit musicians to log only their own registered PDF uploads, and allow
-- deletion only at the same scope as PDF visibility/management.

drop policy if exists "directors can create activity" on public.activity_events;
drop policy if exists "directors and uploaders can create file activity" on public.activity_events;
create policy "directors and uploaders can create file activity"
  on public.activity_events for insert to authenticated with check (
    actor_id = auth.uid()
    and (
      public.is_ensemble_director(ensemble_id)
      or (
        type = 'version_uploaded'
        and exists (
          select 1
          from public.piece_files pf
          join public.pieces p on p.id = pf.piece_id
          join public.concerts c on c.id = p.concert_id
          where pf.piece_id = activity_events.piece_id
            and pf.uploader_id = auth.uid()
            and pf.file_kind = 'musician_part'
            and p.concert_id = activity_events.concert_id
            and c.ensemble_id = activity_events.ensemble_id
        )
      )
    )
  );

grant delete on public.piece_files to authenticated;

drop policy if exists "directors or uploaders can delete piece files" on public.piece_files;
create policy "directors or uploaders can delete piece files"
  on public.piece_files for delete to authenticated using (
    exists (
      select 1
      from public.pieces p
      join public.concerts c on c.id = p.concert_id
      where p.id = piece_files.piece_id
        and (
          public.is_ensemble_director(c.ensemble_id)
          or (
            piece_files.file_kind = 'musician_part'
            and piece_files.uploader_id = auth.uid()
            and public.is_ensemble_member(c.ensemble_id)
          )
        )
    )
  );

drop policy if exists "directors or uploaders can delete piece pdfs" on storage.objects;
create policy "directors or uploaders can delete piece pdfs"
  on storage.objects for delete to authenticated using (
    bucket_id = 'piece-pdfs'
    and array_length(storage.foldername(name), 1) = 4
    and (storage.foldername(name))[1] = 'pieces'
    and (storage.foldername(name))[3] in ('conductor_score', 'musician_part')
    and exists (
      select 1
      from public.pieces p
      join public.concerts c on c.id = p.concert_id
      where p.id = (storage.foldername(name))[2]::uuid
        and (
          public.is_ensemble_director(c.ensemble_id)
          or (
            (storage.foldername(name))[3] = 'musician_part'
            and (storage.foldername(name))[4] = auth.uid()::text
            and public.is_ensemble_member(c.ensemble_id)
          )
        )
    )
  );
