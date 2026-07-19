-- Visibility is a single state, not a personal source plus a shared copy.
-- Keep the shared record from legacy publish pairs and remove its personal
-- predecessor. Target records remain attached to the one shared annotation.
delete from public.official_part_annotations personal
using public.official_part_annotations shared
where shared.published_from_annotation_id = personal.id
  and personal.visibility = 'personal'
  and shared.visibility = 'shared';

update public.official_part_annotations
set published_from_annotation_id = null,
    published_from_created_at = null
where published_from_annotation_id is not null
   or published_from_created_at is not null;

-- A personal note may retain dormant target choices. They are unreadable while
-- private, and securely reactivate only if its author republishes the same note.
drop trigger if exists official_part_annotations_prevent_private_with_targets on public.official_part_annotations;
drop function if exists public.prevent_private_annotation_with_targets();

create or replace function public.validate_official_part_annotation_target()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select case
    when a.target_kind = 'conductor_score' then 'Conductor score'
    else concat_ws(' / ', source_part.instrument, nullif(source_part.subtype_label, ''), source_part.part_label)
  end into new.source_part_label
  from public.official_part_annotations a
  left join public.official_piece_parts source_part on source_part.id = a.official_part_id
  where a.id = new.annotation_id;

  if not exists (
    select 1
    from public.official_part_annotations a
    join public.official_piece_parts target_part on target_part.id = new.target_part_id
    where a.id = new.annotation_id
      and a.visibility = 'shared'
      and target_part.piece_id = a.piece_id
      and (
        a.target_kind = 'conductor_score'
        or (a.target_kind = 'official_part' and a.official_part_id <> target_part.id)
      )
  ) then
    raise exception 'Annotation targets must be different official parts in the same piece and source a shared annotation';
  end if;
  return new;
end;
$$;

create or replace function public.can_manage_annotation_target(target_annotation_id uuid, target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.official_part_annotations a
    join public.official_piece_parts target_part on target_part.id = target_part_id
    where a.id = target_annotation_id
      and a.author_id = auth.uid()
      and a.visibility = 'shared'
      and target_part.piece_id = a.piece_id
      and (
        (a.author_role = 'director' and public.can_manage_official_piece_sources(a.piece_id))
        or (
          a.author_role = 'section_leader'
          and a.target_kind = 'official_part'
          and a.official_part_id <> target_part.id
          and public.is_active_section_leader_for_part(a.official_part_id)
          and public.is_active_section_leader_for_part(target_part.id)
        )
      )
  );
$$;

-- Shared conductor-score notes are director notes that can disseminate to an
-- official part. Shared part notes keep their established director/leader scope.
drop policy if exists "directors and leaders create scoped shared annotations" on public.official_part_annotations;
create policy "directors and leaders create scoped shared annotations" on public.official_part_annotations
  for insert to authenticated with check (
    author_id = auth.uid() and visibility = 'shared' and (
      (target_kind = 'official_part' and author_role = public.annotation_author_role(official_part_id) and public.can_create_shared_annotation(official_part_id))
      or (target_kind = 'conductor_score' and author_role = 'director' and public.can_manage_official_piece_sources(piece_id))
    )
  );

drop policy if exists "authors update allowed annotations" on public.official_part_annotations;
create policy "authors update allowed annotations" on public.official_part_annotations
  for update to authenticated using (author_id = auth.uid()) with check (
    author_id = auth.uid() and (
      (visibility = 'personal' and (
        (target_kind = 'conductor_score' and author_role = 'director' and public.can_manage_official_piece_sources(piece_id))
        or (target_kind = 'official_part' and ((author_role = 'musician' and public.can_create_personal_annotation(official_part_id)) or (author_role = 'section_leader' and public.is_active_section_leader_for_part(official_part_id)) or (author_role = 'director' and public.can_manage_official_piece_sources(piece_id))))
      ))
      or (visibility = 'shared' and (
        (target_kind = 'official_part' and author_role = public.annotation_author_role(official_part_id) and public.can_create_shared_annotation(official_part_id))
        or (target_kind = 'conductor_score' and author_role = 'director' and public.can_manage_official_piece_sources(piece_id))
      ))
    )
  );

drop policy if exists "annotation readers retain exact target and dissemination scope" on public.official_part_annotations;
create policy "annotation readers retain exact target and dissemination scope" on public.official_part_annotations
  for select to authenticated using (
    public.can_manage_official_piece_sources(piece_id)
    or author_id = auth.uid()
    or (target_kind = 'official_part' and visibility = 'shared' and public.can_read_official_part(official_part_id))
    or (
      visibility = 'shared'
      and exists (
        select 1 from public.official_part_annotation_targets t
        where t.annotation_id = official_part_annotations.id
          and public.can_read_annotation_target(t.annotation_id, t.target_part_id)
      )
    )
  );
