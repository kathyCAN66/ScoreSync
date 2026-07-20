-- Per-director active-dashboard ordering and read-only access to archived work.
create table if not exists public.ensemble_dashboard_orders (
  user_id uuid not null references public.profiles(id) on delete cascade,
  ensemble_id uuid not null references public.ensembles(id) on delete cascade,
  position integer not null check (position >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, ensemble_id)
);
create index if not exists ensemble_dashboard_orders_user_position_idx on public.ensemble_dashboard_orders (user_id, position);
alter table public.ensemble_dashboard_orders enable row level security;
grant select, insert, update, delete on public.ensemble_dashboard_orders to authenticated;
drop policy if exists "directors manage their dashboard order" on public.ensemble_dashboard_orders;
create policy "directors manage their dashboard order" on public.ensemble_dashboard_orders
  for all using (user_id = auth.uid() and exists (select 1 from public.profiles where id = auth.uid() and role = 'director'))
  with check (user_id = auth.uid() and exists (select 1 from public.profiles where id = auth.uid() and role = 'director'));

-- Current membership is the archival-access boundary. Removed memberships no
-- longer satisfy these functions, so archive never restores removed access.
create or replace function public.can_access_concert(target_concert_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.concerts c
    join public.ensembles e on e.id = c.ensemble_id
    join public.ensemble_memberships m on m.ensemble_id = c.ensemble_id
    where c.id = target_concert_id and m.user_id = auth.uid()
      and (
        e.archived_at is not null or c.archived_at is not null
        or m.role = 'director'
        or exists (select 1 from public.concert_participants cp where cp.concert_id = c.id and cp.membership_id = m.id)
      )
  );
$$;

drop policy if exists "members can read active ensembles and directors can read archived" on public.ensembles;
drop policy if exists "current members can read ensembles including archived" on public.ensembles;
create policy "current members can read ensembles including archived" on public.ensembles
  for select using (owner_id = auth.uid() or public.is_ensemble_member(id));

-- File reads remain private: directors may read conductor scores; musicians
-- may read only their own musician parts. Manage/upload remains active-only.
create or replace function public.can_manage_piece_file(target_piece_id uuid, target_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.pieces p
    join public.concerts c on c.id = p.concert_id
    join public.ensembles e on e.id = c.ensemble_id
    join public.ensemble_memberships m on m.ensemble_id = c.ensemble_id
    where p.id = target_piece_id and m.user_id = auth.uid()
      and e.archived_at is null and c.archived_at is null
      and ((target_kind = 'conductor_score' and m.role = 'director') or target_kind = 'musician_part')
      and (m.role = 'director' or exists (select 1 from public.concert_participants cp where cp.concert_id = c.id and cp.membership_id = m.id))
  );
$$;
create or replace function public.can_read_piece_file(target_piece_id uuid, target_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.pieces p join public.concerts c on c.id = p.concert_id
    join public.ensemble_memberships m on m.ensemble_id = c.ensemble_id
    where p.id = target_piece_id and m.user_id = auth.uid() and public.can_access_concert(c.id)
      and ((target_kind = 'conductor_score' and m.role = 'director') or target_kind = 'musician_part')
  );
$$;

drop policy if exists "directors can read all piece files" on public.piece_files;
create policy "directors can read all piece files" on public.piece_files for select using (can_read_piece_file(piece_id, file_kind) and exists (
  select 1 from public.pieces p join public.concerts c on c.id = p.concert_id where p.id = piece_files.piece_id and public.is_ensemble_director(c.ensemble_id)
));
drop policy if exists "musicians can read their own parts" on public.piece_files;
create policy "musicians can read their own parts" on public.piece_files for select using (file_kind = 'musician_part' and uploader_id = auth.uid() and can_read_piece_file(piece_id, file_kind));
drop policy if exists "piece pdf reads follow file permissions" on storage.objects;
create policy "piece pdf reads follow file permissions" on storage.objects for select to authenticated using (
  bucket_id = 'piece-pdfs' and exists (select 1 from public.piece_files pf where pf.storage_path = name and public.can_read_piece_file(pf.piece_id, pf.file_kind))
);
drop policy if exists "directors or uploaders can delete piece files" on public.piece_files;
create policy "directors or uploaders can delete piece files" on public.piece_files for delete to authenticated using (
  can_manage_piece_file(piece_id, file_kind) and (
    exists (select 1 from public.pieces p join public.concerts c on c.id = p.concert_id where p.id = piece_files.piece_id and public.is_ensemble_director(c.ensemble_id))
    or (file_kind = 'musician_part' and uploader_id = auth.uid())
  )
);
drop policy if exists "directors or uploaders can delete piece pdfs" on storage.objects;
create policy "directors or uploaders can delete piece pdfs" on storage.objects for delete to authenticated using (
  bucket_id = 'piece-pdfs' and exists (
    select 1 from public.piece_files pf
    where pf.storage_path = name and public.can_manage_piece_file(pf.piece_id, pf.file_kind)
      and ((storage.foldername(name))[3] = 'conductor_score' or (storage.foldername(name))[4] = auth.uid()::text)
  )
);
