-- Director lifecycle controls and deterministic concert set-list ordering.
alter table public.ensembles add column if not exists archived_at timestamptz;
alter table public.concerts add column if not exists archived_at timestamptz;
alter table public.pieces add column if not exists set_order integer;

with ranked as (
  select id, row_number() over (partition by concert_id order by created_at, id) as position
  from public.pieces
)
update public.pieces p set set_order = ranked.position from ranked
where p.id = ranked.id and p.set_order is null;

alter table public.pieces alter column set_order set not null;
create unique index if not exists pieces_concert_set_order_unique on public.pieces (concert_id, set_order);
create index if not exists ensembles_active_idx on public.ensembles (archived_at) where archived_at is null;
create index if not exists concerts_active_idx on public.concerts (ensemble_id, archived_at) where archived_at is null;

-- Archived resources are director-only. Active concerts retain the existing
-- assigned-musician behavior, while archived ensembles cannot leak via RLS.
create or replace function public.can_access_concert(target_concert_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.concerts c
    join public.ensembles e on e.id = c.ensemble_id
    join public.ensemble_memberships m on m.ensemble_id = c.ensemble_id
    where c.id = target_concert_id and e.archived_at is null
      and (c.archived_at is null or m.role = 'director')
      and m.user_id = auth.uid()
      and (m.role = 'director' or exists (
        select 1 from public.concert_participants cp
        where cp.concert_id = c.id and cp.membership_id = m.id
      ))
  );
$$;

drop policy if exists "members can read ensembles" on public.ensembles;
create policy "members can read active ensembles and directors can read archived" on public.ensembles
  for select using (public.is_ensemble_member(id) and (archived_at is null or public.is_ensemble_director(id)));

-- A deliberate delete removes an ensemble's scoped relational data only.
-- Profiles/auth users are referenced with restrictive/cascading relationships
-- in the correct direction and are never deleted by this operation.
create or replace function public.delete_piece_with_files(target_piece_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare paths text[];
begin
  if not exists (
    select 1 from public.pieces p join public.concerts c on c.id = p.concert_id
    where p.id = target_piece_id and public.is_ensemble_director(c.ensemble_id)
  ) then raise exception 'Director access required'; end if;
  select coalesce(array_agg(storage_path), '{}') into paths from public.piece_files where piece_id = target_piece_id;
  -- Metadata is removed transactionally. The API removes these exact private
  -- objects with the service client immediately after this RPC succeeds.
  delete from public.pieces where id = target_piece_id;
  return jsonb_build_object('storagePaths', to_jsonb(paths));
end;
$$;
grant execute on function public.delete_piece_with_files(uuid) to authenticated;
