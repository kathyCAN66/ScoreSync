-- Private PDF score/part storage and immutable upload metadata.
-- The bucket itself is created in the Supabase dashboard (see project README/hand-off).

create table if not exists public.piece_files (
  id uuid primary key default gen_random_uuid(),
  piece_id uuid not null references public.pieces(id) on delete cascade,
  file_kind text not null check (file_kind in ('conductor_score', 'musician_part')),
  uploader_id uuid not null references public.profiles(id) on delete restrict,
  original_filename text not null check (char_length(trim(original_filename)) between 1 and 255),
  storage_path text not null unique,
  uploaded_at timestamptz not null default now(),
  version_number integer not null default 0 check (version_number >= 1),
  unique (piece_id, file_kind, uploader_id, version_number)
);

create index if not exists piece_files_piece_uploaded_idx
  on public.piece_files (piece_id, uploaded_at desc);

create or replace function public.assign_piece_file_version()
returns trigger language plpgsql as $$
begin
  -- Serialize version allocation for one piece/kind/uploader tuple.
  perform pg_advisory_xact_lock(hashtextextended(new.piece_id::text || ':' || new.file_kind || ':' || new.uploader_id::text, 0));
  if new.version_number = 0 then
    select coalesce(max(version_number), 0) + 1
      into new.version_number
      from public.piece_files
      where piece_id = new.piece_id
        and file_kind = new.file_kind
        and uploader_id = new.uploader_id;
  end if;
  return new;
end;
$$;

drop trigger if exists piece_files_assign_version on public.piece_files;
create trigger piece_files_assign_version
  before insert on public.piece_files
  for each row execute function public.assign_piece_file_version();

create or replace function public.can_manage_piece_file(target_piece_id uuid, target_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.pieces p
    join public.concerts c on c.id = p.concert_id
    join public.ensemble_memberships m on m.ensemble_id = c.ensemble_id
    where p.id = target_piece_id
      and m.user_id = auth.uid()
      and (
        (target_kind = 'conductor_score' and m.role = 'director')
        or target_kind = 'musician_part'
      )
  );
$$;

alter table public.piece_files enable row level security;
grant select, insert on public.piece_files to authenticated;

drop policy if exists "directors can read all piece files" on public.piece_files;
create policy "directors can read all piece files" on public.piece_files for select using (
  exists (
    select 1 from public.pieces p
    join public.concerts c on c.id = p.concert_id
    where p.id = piece_files.piece_id and public.is_ensemble_director(c.ensemble_id)
  )
);
drop policy if exists "musicians can read their own parts" on public.piece_files;
create policy "musicians can read their own parts" on public.piece_files for select using (
  file_kind = 'musician_part' and uploader_id = auth.uid() and public.can_manage_piece_file(piece_id, 'musician_part')
);
drop policy if exists "authorized users can record own files" on public.piece_files;
create policy "authorized users can record own files" on public.piece_files for insert with check (
  uploader_id = auth.uid()
  and public.can_manage_piece_file(piece_id, file_kind)
  and storage_path = 'pieces/' || piece_id::text || '/' || file_kind || '/' || auth.uid()::text || '/' || split_part(storage_path, '/', 6)
  and lower(right(storage_path, 4)) = '.pdf'
);

-- Storage object paths are deliberately deterministic in structure but opaque in name:
-- pieces/{piece-id}/{file-kind}/{uploader-id}/{random}.pdf
-- The bucket must remain private. These policies enforce the same role boundary
-- before a browser can write/read an object.
drop policy if exists "piece pdf uploads are authorized" on storage.objects;
create policy "piece pdf uploads are authorized" on storage.objects for insert to authenticated with check (
  bucket_id = 'piece-pdfs'
  and array_length(storage.foldername(name), 1) = 4
  and (storage.foldername(name))[1] = 'pieces'
  and (storage.foldername(name))[4] = auth.uid()::text
  and (storage.foldername(name))[3] in ('conductor_score', 'musician_part')
  and lower(storage.extension(name)) = 'pdf'
  and coalesce(metadata->>'mimetype', '') = 'application/pdf'
  and coalesce((metadata->>'size')::bigint, 0) between 1 and 26214400
  and public.can_manage_piece_file((storage.foldername(name))[2]::uuid, (storage.foldername(name))[3])
);
drop policy if exists "piece pdf reads follow file permissions" on storage.objects;
create policy "piece pdf reads follow file permissions" on storage.objects for select to authenticated using (
  bucket_id = 'piece-pdfs'
  and (
    exists (
      select 1 from public.piece_files pf
      where pf.storage_path = name
    )
    -- Lets an uploader's API request verify a just-uploaded object before its
    -- metadata row exists. It does not allow viewing anyone else's files.
    or (
      array_length(storage.foldername(name), 1) = 4
      and (storage.foldername(name))[1] = 'pieces'
      and (storage.foldername(name))[4] = auth.uid()::text
      and (storage.foldername(name))[3] in ('conductor_score', 'musician_part')
      and public.can_manage_piece_file((storage.foldername(name))[2]::uuid, (storage.foldername(name))[3])
    )
  )
);
