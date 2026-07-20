-- Concert participation is deliberately separate from ensemble membership.
-- Existing members are backfilled once so this migration preserves access to
-- existing concerts; later ensemble joins do not create participation rows.

create table if not exists public.concert_participants (
  concert_id uuid not null references public.concerts(id) on delete cascade,
  membership_id uuid not null references public.ensemble_memberships(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (concert_id, membership_id)
);

create index if not exists concert_participants_membership_concert_idx
  on public.concert_participants (membership_id, concert_id);

create or replace function public.validate_concert_participant()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1
    from public.concerts c
    join public.ensemble_memberships m on m.id = new.membership_id
    where c.id = new.concert_id and c.ensemble_id = m.ensemble_id
  ) then
    raise exception 'Concert participant must belong to the concert ensemble';
  end if;
  return new;
end;
$$;

drop trigger if exists concert_participants_validate_ensemble on public.concert_participants;
create trigger concert_participants_validate_ensemble
  before insert or update on public.concert_participants
  for each row execute function public.validate_concert_participant();

insert into public.concert_participants (concert_id, membership_id)
select c.id, m.id
from public.concerts c
join public.ensemble_memberships m on m.ensemble_id = c.ensemble_id
where m.role = 'musician'
on conflict do nothing;

create or replace function public.can_access_concert(target_concert_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.concerts c
    join public.ensemble_memberships m on m.ensemble_id = c.ensemble_id
    where c.id = target_concert_id
      and m.user_id = auth.uid()
      and (
        m.role = 'director'
        or exists (
          select 1 from public.concert_participants cp
          where cp.concert_id = c.id and cp.membership_id = m.id
        )
      )
  );
$$;

alter table public.concert_participants enable row level security;
grant select, insert, delete on public.concert_participants to authenticated;

drop policy if exists "directors can read concert participants" on public.concert_participants;
create policy "directors can read concert participants" on public.concert_participants
  for select using (
    exists (
      select 1 from public.concerts c
      where c.id = concert_participants.concert_id
        and public.is_ensemble_director(c.ensemble_id)
    )
  );
drop policy if exists "musicians can read own concert participation" on public.concert_participants;
create policy "musicians can read own concert participation" on public.concert_participants
  for select using (
    exists (
      select 1 from public.ensemble_memberships m
      where m.id = concert_participants.membership_id and m.user_id = auth.uid()
    )
  );
drop policy if exists "directors can add concert participants" on public.concert_participants;
create policy "directors can add concert participants" on public.concert_participants
  for insert with check (
    exists (
      select 1 from public.concerts c
      where c.id = concert_participants.concert_id
        and public.is_ensemble_director(c.ensemble_id)
    )
  );
drop policy if exists "directors can remove concert participants" on public.concert_participants;
create policy "directors can remove concert participants" on public.concert_participants
  for delete using (
    exists (
      select 1 from public.concerts c
      where c.id = concert_participants.concert_id
        and public.is_ensemble_director(c.ensemble_id)
    )
  );

drop policy if exists "members can read concerts" on public.concerts;
drop policy if exists "assigned musicians and directors can read concerts" on public.concerts;
create policy "assigned musicians and directors can read concerts" on public.concerts
  for select using (public.can_access_concert(id));

drop policy if exists "members can read pieces" on public.pieces;
drop policy if exists "assigned musicians and directors can read pieces" on public.pieces;
create policy "assigned musicians and directors can read pieces" on public.pieces
  for select using (public.can_access_concert(concert_id));

-- Keep all PDF metadata and private object reads aligned with piece access.
create or replace function public.can_manage_piece_file(target_piece_id uuid, target_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.pieces p
    join public.concerts c on c.id = p.concert_id
    join public.ensemble_memberships m on m.ensemble_id = c.ensemble_id
    where p.id = target_piece_id
      and m.user_id = auth.uid()
      and public.can_access_concert(c.id)
      and (
        (target_kind = 'conductor_score' and m.role = 'director')
        or target_kind = 'musician_part'
      )
  );
$$;

drop policy if exists "directors can read all piece files" on public.piece_files;
create policy "directors can read all piece files" on public.piece_files for select using (
  exists (
    select 1 from public.pieces p join public.concerts c on c.id = p.concert_id
    where p.id = piece_files.piece_id and public.is_ensemble_director(c.ensemble_id)
  )
);
drop policy if exists "musicians can read their own parts" on public.piece_files;
create policy "musicians can read their own parts" on public.piece_files for select using (
  file_kind = 'musician_part' and uploader_id = auth.uid()
  and public.can_manage_piece_file(piece_id, 'musician_part')
);
drop policy if exists "directors or uploaders can delete piece files" on public.piece_files;
create policy "directors or uploaders can delete piece files" on public.piece_files for delete to authenticated using (
  exists (
    select 1 from public.pieces p join public.concerts c on c.id = p.concert_id
    where p.id = piece_files.piece_id and (
      public.is_ensemble_director(c.ensemble_id)
      or (piece_files.file_kind = 'musician_part' and piece_files.uploader_id = auth.uid() and public.can_access_concert(c.id))
    )
  )
);
drop policy if exists "piece pdf reads follow file permissions" on storage.objects;
create policy "piece pdf reads follow file permissions" on storage.objects for select to authenticated using (
  bucket_id = 'piece-pdfs' and exists (
    select 1 from public.piece_files pf
    where pf.storage_path = name
      and public.can_manage_piece_file(pf.piece_id, pf.file_kind)
  )
);
drop policy if exists "directors or uploaders can delete piece pdfs" on storage.objects;
create policy "directors or uploaders can delete piece pdfs" on storage.objects for delete to authenticated using (
  bucket_id = 'piece-pdfs' and exists (
    select 1 from public.piece_files pf
    where pf.storage_path = name and (
      public.can_manage_piece_file(pf.piece_id, pf.file_kind)
      and ((storage.foldername(name))[3] = 'conductor_score' or (storage.foldername(name))[4] = auth.uid()::text)
    )
  )
);

drop policy if exists "members can read activity" on public.activity_events;
create policy "members can read activity" on public.activity_events for select using (
  public.is_ensemble_director(ensemble_id)
  or (concert_id is null and public.is_ensemble_member(ensemble_id))
  or (concert_id is not null and public.can_access_concert(concert_id))
);
