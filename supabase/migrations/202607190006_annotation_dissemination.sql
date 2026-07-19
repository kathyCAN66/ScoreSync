-- Dissemination keeps one annotation as the authoritative source and grants it
-- to additional official parts. Targets intentionally have no PDF coordinates:
-- they are sidebar-only notes on a different PDF.
create table if not exists public.official_part_annotation_targets (
  annotation_id uuid not null references public.official_part_annotations(id) on delete cascade,
  target_part_id uuid not null references public.official_piece_parts(id) on delete cascade,
  source_part_label text not null default '',
  created_at timestamptz not null default now(),
  primary key (annotation_id, target_part_id)
);

alter table public.official_part_annotation_targets
  add column if not exists source_part_label text not null default '';

create index if not exists official_part_annotation_targets_part_idx
  on public.official_part_annotation_targets(target_part_id, annotation_id);

create or replace function public.validate_official_part_annotation_target()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select concat_ws(' / ', source_part.instrument, nullif(source_part.subtype_label, ''), source_part.part_label)
    into new.source_part_label
  from public.official_part_annotations a
  join public.official_piece_parts source_part on source_part.id = a.official_part_id
  where a.id = new.annotation_id;
  if not exists (
    select 1
    from public.official_part_annotations a
    join public.official_piece_parts source_part on source_part.id = a.official_part_id
    join public.official_piece_parts target_part on target_part.id = new.target_part_id
    where a.id = new.annotation_id
      and a.target_kind = 'official_part'
      and a.visibility = 'shared'
      and source_part.piece_id = target_part.piece_id
      and source_part.id <> target_part.id
  ) then
    raise exception 'Annotation targets must be different official parts in the same piece and source a shared annotation';
  end if;
  return new;
end;
$$;

drop trigger if exists official_part_annotation_targets_validate on public.official_part_annotation_targets;
create trigger official_part_annotation_targets_validate
  before insert or update on public.official_part_annotation_targets
  for each row execute function public.validate_official_part_annotation_target();

-- An author may only share a note that they authored. Directors may use every
-- part in their ensemble; leaders must use parts in their active section.
create or replace function public.can_manage_annotation_target(target_annotation_id uuid, target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.official_part_annotations a
    join public.official_piece_parts source_part on source_part.id = a.official_part_id
    join public.official_piece_parts target_part on target_part.id = target_part_id
    where a.id = target_annotation_id
      and a.author_id = auth.uid()
      and a.target_kind = 'official_part'
      and a.visibility = 'shared'
      and source_part.piece_id = target_part.piece_id
      and source_part.id <> target_part.id
      and (
        (a.author_role = 'director' and public.can_manage_official_piece_sources(source_part.piece_id))
        or (
          a.author_role = 'section_leader'
          and public.is_active_section_leader_for_part(source_part.id)
          and public.is_active_section_leader_for_part(target_part.id)
        )
      )
  );
$$;

create or replace function public.can_read_annotation_target(target_annotation_id uuid, target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.official_part_annotations a
    join public.official_piece_parts target_part on target_part.id = target_part_id
    where a.id = target_annotation_id
      and (
        a.author_id = auth.uid()
        or public.can_manage_official_piece_sources(a.piece_id)
        or (
          a.target_kind = 'official_part'
          and a.visibility = 'shared'
          and public.can_read_official_part(target_part.id)
        )
      )
  );
$$;

-- A source annotation must become private only after its target shares have
-- been removed; this prevents orphaned shares from silently changing scope.
create or replace function public.prevent_private_annotation_with_targets()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.visibility = 'shared' and new.visibility = 'personal'
    and exists (select 1 from public.official_part_annotation_targets t where t.annotation_id = old.id) then
    raise exception 'Remove annotation target shares before making this annotation personal';
  end if;
  return new;
end;
$$;

drop trigger if exists official_part_annotations_prevent_private_with_targets on public.official_part_annotations;
create trigger official_part_annotations_prevent_private_with_targets
  before update on public.official_part_annotations
  for each row execute function public.prevent_private_annotation_with_targets();

alter table public.official_part_annotation_targets enable row level security;
grant select, insert, delete on public.official_part_annotation_targets to authenticated;

drop policy if exists "annotation target readers retain target-part scope" on public.official_part_annotation_targets;
drop policy if exists "annotation authors manage scoped targets" on public.official_part_annotation_targets;
drop policy if exists "annotation authors remove scoped targets" on public.official_part_annotation_targets;
create policy "annotation target readers retain target-part scope" on public.official_part_annotation_targets
  for select to authenticated using (public.can_read_annotation_target(annotation_id, target_part_id));
create policy "annotation authors manage scoped targets" on public.official_part_annotation_targets
  for insert to authenticated with check (public.can_manage_annotation_target(annotation_id, target_part_id));
create policy "annotation authors remove scoped targets" on public.official_part_annotation_targets
  for delete to authenticated using (public.can_manage_annotation_target(annotation_id, target_part_id));

-- Let an authorized target recipient read the source annotation, but only when
-- that source is shared. Personal annotations never gain this path.
drop policy if exists "annotation readers retain exact target scope" on public.official_part_annotations;
create policy "annotation readers retain exact target and dissemination scope" on public.official_part_annotations
  for select to authenticated using (
    public.can_manage_official_piece_sources(piece_id)
    or author_id = auth.uid()
    or (target_kind = 'official_part' and visibility = 'shared' and public.can_read_official_part(official_part_id))
    or (
      target_kind = 'official_part' and visibility = 'shared'
      and exists (
        select 1 from public.official_part_annotation_targets t
        where t.annotation_id = official_part_annotations.id
          and public.can_read_annotation_target(t.annotation_id, t.target_part_id)
      )
    )
  );
