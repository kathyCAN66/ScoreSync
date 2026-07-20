-- Restore the section-library grant to every official part in the section
-- leader's own ensemble instrument. Assignment-task status must not remove a
-- leader's existing read/review access to that section.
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
