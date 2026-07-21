-- Repair dissemination on deployments where the older target trigger or the
-- later suggestion RLS replacement is active. This migration is intentionally
-- idempotent and does not alter any existing annotations or target rows.

-- A conductor-score annotation has no official_part_id. Give it an explicit,
-- non-null source label before the target row is checked or inserted.
create or replace function public.validate_official_part_annotation_target()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  resolved_source_label text;
begin
  select case
    when a.target_kind = 'conductor_score' then 'Conductor score'
    else concat_ws(' / ', source_part.instrument, nullif(source_part.subtype_label, ''), source_part.part_label)
  end
  into resolved_source_label
  from public.official_part_annotations a
  left join public.official_piece_parts source_part on source_part.id = a.official_part_id
  where a.id = new.annotation_id;

  if not found then
    raise exception 'Annotation target source does not exist';
  end if;

  new.source_part_label := coalesce(resolved_source_label, 'Official part');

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

-- Keep the existing director/section-leader scope for part annotations, and
-- restore the intended director-only shared conductor-score path.
drop policy if exists "directors and leaders create scoped shared annotations" on public.official_part_annotations;
create policy "directors and leaders create scoped shared annotations" on public.official_part_annotations
  for insert to authenticated with check (
    author_id = auth.uid() and visibility = 'shared' and (
      (target_kind = 'official_part'
        and author_role = public.annotation_author_role(official_part_id)
        and public.can_create_shared_annotation(official_part_id))
      or (target_kind = 'conductor_score'
        and author_role = 'director'
        and public.can_manage_official_piece_sources(piece_id))
    )
  );

-- The suggestion migration replaced this policy and inadvertently omitted the
-- shared conductor-score branch. Retain its personal/suggestion conditions.
drop policy if exists "authors update allowed annotations" on public.official_part_annotations;
create policy "authors update allowed annotations" on public.official_part_annotations
  for update to authenticated using (author_id = auth.uid()) with check (
    author_id = auth.uid() and (
      (visibility = 'suggested' and target_kind = 'official_part'
        and author_role = 'musician'
        and public.can_create_personal_annotation(official_part_id))
      or (visibility = 'personal' and (
        (target_kind = 'conductor_score' and author_role = 'director'
          and public.can_manage_official_piece_sources(piece_id))
        or (target_kind = 'official_part' and (
          (author_role = 'musician' and public.can_create_personal_annotation(official_part_id))
          or (author_role = 'section_leader' and public.is_active_section_leader_for_part(official_part_id))
          or (author_role = 'director' and public.can_manage_official_piece_sources(piece_id))
        ))
      ))
      or (visibility = 'shared' and (
        (target_kind = 'official_part'
          and author_role = public.annotation_author_role(official_part_id)
          and public.can_create_shared_annotation(official_part_id))
        or (target_kind = 'conductor_score' and author_role = 'director'
          and public.can_manage_official_piece_sources(piece_id))
      ))
    )
  );
