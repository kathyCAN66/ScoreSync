-- Permanently remove one official source only.  These functions deliberately
-- delete metadata first: every Storage read policy is metadata-backed, so this
-- revokes existing callers before the API's service client removes the object.
-- The API receives only the exact paths returned here and never derives broad
-- storage prefixes from request input.

create or replace function public.delete_official_conductor_score_permanently(target_piece_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  score_path text;
begin
  if not exists (
    select 1
    from public.pieces p
    join public.concerts c on c.id = p.concert_id
    where p.id = target_piece_id
      and public.is_ensemble_director(c.ensemble_id)
  ) then
    raise exception 'Director access required';
  end if;

  select storage_path into score_path
  from public.official_conductor_scores
  where piece_id = target_piece_id
  for update;

  if score_path is null then
    raise exception 'Conductor score not found';
  end if;

  delete from public.official_conductor_scores where piece_id = target_piece_id;

  return jsonb_build_object('storagePaths', jsonb_build_array(score_path));
end;
$$;

create or replace function public.delete_official_part_permanently(target_piece_id uuid, target_part_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  part_path text;
  assignment_count integer;
begin
  if not exists (
    select 1
    from public.pieces p
    join public.concerts c on c.id = p.concert_id
    where p.id = target_piece_id
      and public.is_ensemble_director(c.ensemble_id)
  ) then
    raise exception 'Director access required';
  end if;

  select storage_path into part_path
  from public.official_piece_parts
  where id = target_part_id and piece_id = target_piece_id
  for update;

  if part_path is null then
    raise exception 'Official part not found';
  end if;

  select count(*)::integer into assignment_count
  from public.official_part_assignments
  where piece_id = target_piece_id and official_part_id = target_part_id;

  -- Do this explicitly rather than relying only on the FK cascade so the
  -- operation's assignment impact is deterministic and reportable.
  delete from public.official_part_assignments
  where piece_id = target_piece_id and official_part_id = target_part_id;
  delete from public.official_piece_parts
  where id = target_part_id and piece_id = target_piece_id;

  return jsonb_build_object(
    'storagePaths', jsonb_build_array(part_path),
    'removedAssignmentCount', assignment_count
  );
end;
$$;

revoke all on function public.delete_official_conductor_score_permanently(uuid) from public, anon;
revoke all on function public.delete_official_part_permanently(uuid, uuid) from public, anon;
grant execute on function public.delete_official_conductor_score_permanently(uuid) to authenticated;
grant execute on function public.delete_official_part_permanently(uuid, uuid) to authenticated;
