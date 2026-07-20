-- Official library sources are intentionally separate from personal uploads in
-- piece_files. A replacement updates the current source row; personal files
-- remain independent future working copies.

create table if not exists public.official_conductor_scores (
  piece_id uuid primary key references public.pieces(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete restrict,
  original_filename text not null check (char_length(trim(original_filename)) between 1 and 255),
  storage_path text not null unique,
  uploaded_at timestamptz not null default now(),
  version_number integer not null default 1 check (version_number >= 1),
  page_count integer check (page_count >= 1)
);

create table if not exists public.official_piece_parts (
  id uuid primary key default gen_random_uuid(),
  piece_id uuid not null references public.pieces(id) on delete cascade,
  instrument text not null check (char_length(trim(instrument)) between 1 and 120),
  subtype_label text check (subtype_label is null or char_length(trim(subtype_label)) between 1 and 120),
  part_label text not null check (char_length(trim(part_label)) between 1 and 120),
  uploader_id uuid not null references public.profiles(id) on delete restrict,
  original_filename text not null check (char_length(trim(original_filename)) between 1 and 255),
  storage_path text not null unique,
  uploaded_at timestamptz not null default now(),
  version_number integer not null default 1 check (version_number >= 1),
  page_count integer check (page_count >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists official_piece_parts_piece_idx on public.official_piece_parts(piece_id, instrument, part_label);

create table if not exists public.official_part_assignments (
  piece_id uuid not null references public.pieces(id) on delete cascade,
  membership_id uuid not null references public.ensemble_memberships(id) on delete cascade,
  official_part_id uuid not null references public.official_piece_parts(id) on delete cascade,
  assigned_by uuid not null references public.profiles(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  primary key (piece_id, membership_id)
);

create index if not exists official_part_assignments_part_idx on public.official_part_assignments(official_part_id);

create or replace function public.validate_official_part_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1
    from public.pieces p
    join public.concerts c on c.id = p.concert_id
    join public.concert_participants cp on cp.concert_id = c.id
    join public.ensemble_memberships m on m.id = cp.membership_id
    join public.official_piece_parts op on op.id = new.official_part_id
    where p.id = new.piece_id
      and op.piece_id = p.id
      and m.id = new.membership_id
      and m.role = 'musician'
  ) then
    raise exception 'Official part assignments require a musician participating in this concert and a part for this piece';
  end if;
  return new;
end;
$$;

drop trigger if exists official_part_assignments_validate on public.official_part_assignments;
create trigger official_part_assignments_validate
  before insert or update on public.official_part_assignments
  for each row execute function public.validate_official_part_assignment();

create or replace function public.can_manage_official_piece_sources(target_piece_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.pieces p join public.concerts c on c.id = p.concert_id
    where p.id = target_piece_id and public.is_ensemble_director(c.ensemble_id)
  );
$$;

create or replace function public.can_read_official_part(target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_manage_official_piece_sources(op.piece_id) or exists (
    select 1
    from public.official_part_assignments a
    join public.ensemble_memberships m on m.id = a.membership_id
    where a.official_part_id = target_part_id and m.user_id = auth.uid()
  )
  from public.official_piece_parts op where op.id = target_part_id;
$$;

alter table public.official_conductor_scores enable row level security;
alter table public.official_piece_parts enable row level security;
alter table public.official_part_assignments enable row level security;
grant select, insert, update, delete on public.official_conductor_scores, public.official_piece_parts, public.official_part_assignments to authenticated;

drop policy if exists "directors manage official conductor scores" on public.official_conductor_scores;
create policy "directors manage official conductor scores" on public.official_conductor_scores
  for all to authenticated using (public.can_manage_official_piece_sources(piece_id)) with check (public.can_manage_official_piece_sources(piece_id));
drop policy if exists "official parts are visible only to directors or assignees" on public.official_piece_parts;
create policy "official parts are visible only to directors or assignees" on public.official_piece_parts
  for select to authenticated using (public.can_read_official_part(id));
drop policy if exists "directors manage official parts" on public.official_piece_parts;
create policy "directors manage official parts" on public.official_piece_parts
  for all to authenticated using (public.can_manage_official_piece_sources(piece_id)) with check (public.can_manage_official_piece_sources(piece_id));
drop policy if exists "directors read assignment rosters" on public.official_part_assignments;
create policy "directors read assignment rosters" on public.official_part_assignments
  for select to authenticated using (public.can_manage_official_piece_sources(piece_id));
drop policy if exists "musicians read only their own official assignment" on public.official_part_assignments;
create policy "musicians read only their own official assignment" on public.official_part_assignments
  for select to authenticated using (exists (select 1 from public.ensemble_memberships m where m.id = membership_id and m.user_id = auth.uid()));
drop policy if exists "directors manage official assignments" on public.official_part_assignments;
create policy "directors manage official assignments" on public.official_part_assignments
  for all to authenticated using (public.can_manage_official_piece_sources(piece_id)) with check (public.can_manage_official_piece_sources(piece_id) and assigned_by = auth.uid());

-- Official source paths use the same private bucket and opaque filenames:
-- pieces/{piece-id}/official_conductor|official_part/{director-id}/{uuid}.pdf
drop policy if exists "official score and part uploads are authorized" on storage.objects;
create policy "official score and part uploads are authorized" on storage.objects for insert to authenticated with check (
  bucket_id = 'piece-pdfs'
  and array_length(storage.foldername(name), 1) = 4
  and (storage.foldername(name))[1] = 'pieces'
  and (storage.foldername(name))[3] in ('official_conductor', 'official_part')
  and (storage.foldername(name))[4] = auth.uid()::text
  and lower(storage.extension(name)) = 'pdf'
  and coalesce(metadata->>'mimetype', '') = 'application/pdf'
  and coalesce((metadata->>'size')::bigint, 0) between 1 and 26214400
  and public.can_manage_official_piece_sources((storage.foldername(name))[2]::uuid)
);

drop policy if exists "official score and part reads follow assignments" on storage.objects;
create policy "official score and part reads follow assignments" on storage.objects for select to authenticated using (
  bucket_id = 'piece-pdfs' and (
    exists (select 1 from public.official_conductor_scores cs where cs.storage_path = name and public.can_manage_official_piece_sources(cs.piece_id))
    or exists (select 1 from public.official_piece_parts op where op.storage_path = name and public.can_read_official_part(op.id))
  )
);

drop policy if exists "directors delete official score and part sources" on storage.objects;
create policy "directors delete official score and part sources" on storage.objects for delete to authenticated using (
  bucket_id = 'piece-pdfs' and (
    exists (select 1 from public.official_conductor_scores cs where cs.storage_path = name and public.can_manage_official_piece_sources(cs.piece_id))
    or exists (select 1 from public.official_piece_parts op where op.storage_path = name and public.can_manage_official_piece_sources(op.piece_id))
  )
);
