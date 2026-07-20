-- Single authoritative library query. It does not mutate official parts or
-- assignments; it returns each authorized official_part_id as its own row.
-- Re-declare the reviewer/library predicate so this migration is standalone.
create or replace function public.is_active_section_leader_for_part(target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.official_piece_parts op
    join public.pieces p on p.id = op.piece_id
    join public.concerts c on c.id = p.concert_id
    join public.ensemble_memberships m
      on m.ensemble_id = c.ensemble_id and m.user_id = auth.uid()
    where op.id = target_part_id
      and m.role = 'musician'
      and m.leadership_title = 'section_leader'
      and lower(trim(coalesce(m.main_instrument, ''))) = lower(trim(op.instrument))
  );
$$;

create or replace function public.list_accessible_official_piece_parts(target_piece_id uuid)
returns table (
  id uuid,
  piece_id uuid,
  instrument text,
  subtype_label text,
  part_label text,
  original_filename text,
  storage_path text,
  uploaded_at timestamptz,
  version_number integer,
  page_count integer
)
language sql stable security definer set search_path = public as $$
  select
    op.id,
    op.piece_id,
    op.instrument,
    op.subtype_label,
    op.part_label,
    op.original_filename,
    op.storage_path,
    op.uploaded_at,
    op.version_number,
    op.page_count
  from public.official_piece_parts op
  where op.piece_id = target_piece_id
    and (
      public.can_manage_official_piece_sources(op.piece_id)
      or public.is_active_section_leader_for_part(op.id)
      or exists (
        select 1
        from public.official_part_assignments a
        join public.ensemble_memberships m on m.id = a.membership_id
        where a.official_part_id = op.id
          and m.user_id = auth.uid()
      )
    )
  order by lower(trim(op.instrument)), op.part_label, op.id;
$$;

revoke all on function public.list_accessible_official_piece_parts(uuid) from public;
grant execute on function public.list_accessible_official_piece_parts(uuid) to authenticated;
