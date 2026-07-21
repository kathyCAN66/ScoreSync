-- Disregard transitions one existing musician suggestion in place. The caller
-- is authorized inside this narrowly scoped SECURITY DEFINER function so the
-- transition does not depend on generic annotation UPDATE RLS policies.
create or replace function public.disregard_annotation_suggestion(
  target_annotation_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  annotation_piece_id uuid;
  annotation_part_id uuid;
  annotation_visibility text;
  annotation_target_kind text;
  annotation_author_role text;
  resolved_reviewer_role text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select
    a.piece_id,
    a.official_part_id,
    a.visibility,
    a.target_kind,
    a.author_role
  into
    annotation_piece_id,
    annotation_part_id,
    annotation_visibility,
    annotation_target_kind,
    annotation_author_role
  from public.official_part_annotations a
  where a.id = target_annotation_id
  for update;

  if not found
    or annotation_visibility <> 'suggested'
    or annotation_target_kind <> 'official_part'
    or annotation_author_role <> 'musician'
  then
    return false;
  end if;

  if public.can_manage_official_piece_sources(annotation_piece_id) then
    resolved_reviewer_role := 'director';
  elsif public.is_active_section_leader_for_part(annotation_part_id) then
    resolved_reviewer_role := 'section_leader';
  else
    raise exception 'You cannot review suggestions for this part' using errcode = '42501';
  end if;

  update public.official_part_annotations
  set
    visibility = 'personal',
    reviewed_by = auth.uid(),
    reviewer_role = resolved_reviewer_role,
    reviewed_at = now(),
    review_action = 'disregarded',
    approved_by = null,
    approver_role = null,
    approved_at = null,
    updated_at = now()
  where id = target_annotation_id
    and visibility = 'suggested';

  return found;
end;
$$;

revoke all on function public.disregard_annotation_suggestion(uuid) from public;
grant execute on function public.disregard_annotation_suggestion(uuid) to authenticated;
