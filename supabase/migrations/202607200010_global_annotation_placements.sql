-- Replace recipient-only markers with one safe, version-bound global marker
-- plus private per-user overrides. Existing recipient rows remain private.
create table if not exists public.official_part_annotation_global_placements (
  annotation_id uuid not null references public.official_part_annotations(id) on delete cascade,
  target_part_id uuid not null references public.official_piece_parts(id) on delete cascade,
  target_part_version integer not null check (target_part_version >= 1),
  page_number integer not null check (page_number >= 1),
  normalized_x double precision not null check (normalized_x between 0 and 1),
  normalized_y double precision not null check (normalized_y between 0 and 1),
  placed_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (annotation_id, target_part_id, target_part_version)
);

create or replace function public.can_access_annotation_placement(
  placement_annotation_id uuid, placement_target_part_id uuid, placement_target_part_version integer
) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.official_part_annotations annotation
    join public.official_piece_parts target_part on target_part.id = placement_target_part_id
    where annotation.id = placement_annotation_id
      and annotation.visibility = 'shared'
      and target_part.piece_id = annotation.piece_id
      and target_part.version_number = placement_target_part_version
      and public.can_read_official_part(target_part.id)
      and (
        (annotation.target_kind = 'official_part' and annotation.official_part_id = target_part.id)
        or exists (
          select 1 from public.official_part_annotation_targets target
          where target.annotation_id = annotation.id and target.target_part_id = target_part.id
        )
      )
  );
$$;

create or replace function public.can_update_annotation_global_placement(
  placement_annotation_id uuid, placement_target_part_id uuid, placement_target_part_version integer
) returns boolean language sql stable security definer set search_path = public as $$
  select public.can_access_annotation_placement(placement_annotation_id, placement_target_part_id, placement_target_part_version)
    and exists (
      select 1 from public.official_part_annotations annotation
      where annotation.id = placement_annotation_id and (
        public.can_manage_official_piece_sources(annotation.piece_id)
        or (annotation.author_id = auth.uid() and public.can_read_official_part(placement_target_part_id))
        or public.is_active_section_leader_for_part(placement_target_part_id)
      )
    );
$$;

create or replace function public.validate_annotation_global_placement()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.can_access_annotation_placement(new.annotation_id, new.target_part_id, new.target_part_version) then
    raise exception 'Global placement must belong to an accessible shared official part and its current PDF version';
  end if;
  if not exists (select 1 from public.official_piece_parts part where part.id = new.target_part_id and (part.page_count is null or new.page_number <= part.page_count)) then
    raise exception 'Global placement page must exist on the target PDF';
  end if;
  return new;
end;
$$;
drop trigger if exists official_part_annotation_global_placements_validate on public.official_part_annotation_global_placements;
create trigger official_part_annotation_global_placements_validate before insert or update on public.official_part_annotation_global_placements for each row execute function public.validate_annotation_global_placement();

alter table public.official_part_annotation_global_placements enable row level security;
grant select, insert, update on public.official_part_annotation_global_placements to authenticated;
drop policy if exists "eligible viewers read global annotation placements" on public.official_part_annotation_global_placements;
drop policy if exists "eligible viewers create first global annotation placements" on public.official_part_annotation_global_placements;
drop policy if exists "authorized users update global annotation placements" on public.official_part_annotation_global_placements;
create policy "eligible viewers read global annotation placements" on public.official_part_annotation_global_placements for select to authenticated using (public.can_access_annotation_placement(annotation_id, target_part_id, target_part_version));
create policy "eligible viewers create first global annotation placements" on public.official_part_annotation_global_placements for insert to authenticated with check (placed_by = auth.uid() and public.can_access_annotation_placement(annotation_id, target_part_id, target_part_version));
create policy "authorized users update global annotation placements" on public.official_part_annotation_global_placements for update to authenticated using (public.can_update_annotation_global_placement(annotation_id, target_part_id, target_part_version)) with check (placed_by = auth.uid() and public.can_update_annotation_global_placement(annotation_id, target_part_id, target_part_version));

-- A same-part private note that becomes Shared has already been intentionally
-- placed. Promote its source location once; cross-part target coordinates are
-- never copied.
create or replace function public.promote_same_part_annotation_to_global_placement()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.visibility = 'personal' and new.visibility = 'shared' and new.target_kind = 'official_part' then
    insert into public.official_part_annotation_global_placements (
      annotation_id, target_part_id, target_part_version, page_number, normalized_x, normalized_y, placed_by
    ) values (new.id, new.official_part_id, new.official_part_version, new.page_number, new.normalized_x, new.normalized_y, new.author_id)
    on conflict (annotation_id, target_part_id, target_part_version) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists official_part_annotations_promote_same_part_global on public.official_part_annotations;
create trigger official_part_annotations_promote_same_part_global after update of visibility on public.official_part_annotations for each row execute function public.promote_same_part_annotation_to_global_placement();

-- Conductor-score shares can be disseminated to official parts. This corrects
-- the earlier part-source-only predicates that hid those shares from leaders.
create or replace function public.validate_official_part_annotation_target()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select concat_ws(' / ', source_part.instrument, nullif(source_part.subtype_label, ''), source_part.part_label) into new.source_part_label
  from public.official_part_annotations annotation join public.official_piece_parts source_part on source_part.id = annotation.official_part_id where annotation.id = new.annotation_id;
  if not exists (
    select 1 from public.official_part_annotations annotation join public.official_piece_parts target_part on target_part.id = new.target_part_id
    where annotation.id = new.annotation_id and annotation.visibility = 'shared' and annotation.target_kind in ('official_part', 'conductor_score')
      and annotation.piece_id = target_part.piece_id
      and (annotation.target_kind = 'conductor_score' or annotation.official_part_id <> target_part.id)
  ) then raise exception 'Annotation targets must be shared official-part or conductor-score annotations in the same piece'; end if;
  return new;
end;
$$;

create or replace function public.can_read_annotation_target(target_annotation_id uuid, target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.official_part_annotations annotation where annotation.id = target_annotation_id and (annotation.author_id = auth.uid() or public.can_manage_official_piece_sources(annotation.piece_id) or (annotation.visibility = 'shared' and public.can_read_official_part(target_part_id))));
$$;

create or replace function public.can_manage_annotation_target(target_annotation_id uuid, target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.official_part_annotations annotation
    join public.official_piece_parts target_part on target_part.id = target_part_id
    where annotation.id = target_annotation_id and annotation.author_id = auth.uid()
      and annotation.visibility = 'shared' and annotation.piece_id = target_part.piece_id
      and (
        (annotation.author_role = 'director' and public.can_manage_official_piece_sources(annotation.piece_id))
        or (annotation.target_kind = 'official_part' and annotation.author_role = 'section_leader'
          and public.is_active_section_leader_for_part(annotation.official_part_id)
          and public.is_active_section_leader_for_part(target_part.id))
      )
  );
$$;

drop policy if exists "annotation readers retain exact target and dissemination scope" on public.official_part_annotations;
create policy "annotation readers retain exact target and dissemination scope" on public.official_part_annotations for select to authenticated using (
  public.can_manage_official_piece_sources(piece_id) or author_id = auth.uid()
  or (target_kind = 'official_part' and visibility = 'shared' and public.can_read_official_part(official_part_id))
  or (visibility = 'shared' and exists (select 1 from public.official_part_annotation_targets target where target.annotation_id = official_part_annotations.id and public.can_read_annotation_target(target.annotation_id, target.target_part_id)))
);

-- Existing recipient placements are private overrides. Broaden their access
-- predicate so conductor-score target shares and directors work consistently.
create or replace function public.can_manage_annotation_placement(placement_annotation_id uuid, placement_recipient_id uuid, placement_target_part_id uuid, placement_target_part_version integer)
returns boolean language sql stable security definer set search_path = public as $$
  select placement_recipient_id = auth.uid() and public.can_access_annotation_placement(placement_annotation_id, placement_target_part_id, placement_target_part_version);
$$;
