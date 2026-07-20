-- Make section-library authorization explicit at both the helper and policy.
-- It is scoped by official-part ID plus the leader's ensemble instrument, so
-- all same-instrument variants (for example Clarinet 1 and Clarinet 2) remain
-- distinct readable rows.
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

create or replace function public.can_read_official_part(target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.official_piece_parts op
    where op.id = target_part_id
      and (
        public.can_manage_official_piece_sources(op.piece_id)
        or public.is_active_section_leader_for_part(op.id)
        or exists (
          select 1
          from public.official_part_assignments a
          join public.ensemble_memberships m on m.id = a.membership_id
          where a.official_part_id = op.id and m.user_id = auth.uid()
        )
      )
  );
$$;

drop policy if exists "official parts are visible only to directors or assignees" on public.official_piece_parts;
drop policy if exists "official parts are visible to authorized readers" on public.official_piece_parts;
create policy "official parts are visible to authorized readers" on public.official_piece_parts
  for select to authenticated using (public.can_read_official_part(id));
