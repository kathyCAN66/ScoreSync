-- Section-leader access is deliberately task and instrument scoped.  Official
-- PDFs remain single sources; no copied files or annotation layers are created.
create table public.section_leader_assignment_tasks (
  id uuid primary key default gen_random_uuid(),
  concert_id uuid not null references public.concerts(id) on delete cascade,
  piece_id uuid not null references public.pieces(id) on delete cascade,
  instrument text not null check (char_length(trim(instrument)) between 1 and 120),
  leader_membership_id uuid not null references public.ensemble_memberships(id) on delete restrict,
  delegated_by uuid not null references public.profiles(id) on delete restrict,
  due_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'revoked')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index section_leader_assignment_tasks_one_active_section
  on public.section_leader_assignment_tasks(piece_id, lower(instrument))
  where status in ('pending', 'in_progress');
create index section_leader_assignment_tasks_leader_idx
  on public.section_leader_assignment_tasks(leader_membership_id, status, due_at);

create or replace function public.validate_section_leader_assignment_task()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.pieces p join public.concerts c on c.id = p.concert_id
    join public.ensemble_memberships m on m.id = new.leader_membership_id
    where p.id = new.piece_id and p.concert_id = new.concert_id
      and m.ensemble_id = c.ensemble_id and m.role = 'musician'
      and m.leadership_title = 'section_leader'
      and lower(trim(coalesce(m.main_instrument, ''))) = lower(trim(new.instrument))
  ) then
    raise exception 'Delegated tasks require a section leader for the task instrument in this concert ensemble';
  end if;
  return new;
end;
$$;
create trigger section_leader_assignment_tasks_validate
  before insert or update on public.section_leader_assignment_tasks
  for each row execute function public.validate_section_leader_assignment_task();

create or replace function public.can_manage_section_leader_task(target_task_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.section_leader_assignment_tasks t
    join public.concerts c on c.id = t.concert_id
    where t.id = target_task_id and public.is_ensemble_director(c.ensemble_id)
  );
$$;

-- Active delegation is a concert-access grant only for the delegated leader.
-- It does not reveal PDFs by itself; official-part RLS remains instrument scoped.
create or replace function public.can_access_concert(target_concert_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.concerts c
    join public.ensembles e on e.id = c.ensemble_id
    join public.ensemble_memberships m on m.ensemble_id = c.ensemble_id
    where c.id = target_concert_id and m.user_id = auth.uid()
      and (
        e.archived_at is not null or c.archived_at is not null
        or m.role = 'director'
        or exists (select 1 from public.concert_participants cp where cp.concert_id = c.id and cp.membership_id = m.id)
        or exists (select 1 from public.section_leader_assignment_tasks t where t.concert_id = c.id and t.leader_membership_id = m.id and t.status in ('pending', 'in_progress'))
      )
  );
$$;

create or replace function public.is_active_section_leader_for_part(target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.official_piece_parts op
    join public.pieces p on p.id = op.piece_id
    join public.concerts c on c.id = p.concert_id
    join public.ensemble_memberships m on m.ensemble_id = c.ensemble_id and m.user_id = auth.uid()
    where op.id = target_part_id and m.role = 'musician' and m.leadership_title = 'section_leader'
      and lower(trim(m.main_instrument)) = lower(trim(op.instrument))
      and (
        exists (select 1 from public.concert_participants cp where cp.concert_id = c.id and cp.membership_id = m.id)
        or exists (select 1 from public.section_leader_assignment_tasks t where t.piece_id = p.id and t.leader_membership_id = m.id and t.status in ('pending', 'in_progress'))
      )
  );
$$;

create or replace function public.can_read_official_part(target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_manage_official_piece_sources(op.piece_id)
    or public.is_active_section_leader_for_part(op.id)
    or exists (
      select 1 from public.official_part_assignments a
      join public.ensemble_memberships m on m.id = a.membership_id
      where a.official_part_id = target_part_id and m.user_id = auth.uid()
    )
  from public.official_piece_parts op where op.id = target_part_id;
$$;

alter table public.section_leader_assignment_tasks enable row level security;
grant select, insert, update, delete on public.section_leader_assignment_tasks to authenticated;
create policy "directors manage section leader tasks" on public.section_leader_assignment_tasks
  for all to authenticated using (public.can_manage_section_leader_task(id)) with check (public.can_manage_section_leader_task(id));
create policy "leaders read their own section tasks" on public.section_leader_assignment_tasks
  for select to authenticated using (exists (
    select 1 from public.ensemble_memberships m where m.id = leader_membership_id and m.user_id = auth.uid()
  ));

-- A leader may see current assignments only for the exact active task section;
-- this is intentionally narrower than the director assignment roster policy.
create policy "leaders read delegated section assignments" on public.official_part_assignments
  for select to authenticated using (exists (
    select 1
    from public.section_leader_assignment_tasks t
    join public.ensemble_memberships leader on leader.id = t.leader_membership_id
    join public.concert_participants cp on cp.concert_id = t.concert_id and cp.membership_id = official_part_assignments.membership_id
    join public.ensemble_memberships participant on participant.id = cp.membership_id
    where t.piece_id = official_part_assignments.piece_id
      and t.status in ('pending', 'in_progress')
      and leader.user_id = auth.uid()
      and lower(trim(participant.main_instrument)) = lower(trim(t.instrument))
  ));
create policy "leaders read delegated section participants" on public.concert_participants
  for select to authenticated using (exists (
    select 1 from public.section_leader_assignment_tasks t
    join public.ensemble_memberships leader on leader.id = t.leader_membership_id
    join public.ensemble_memberships participant on participant.id = concert_participants.membership_id
    where t.concert_id = concert_participants.concert_id and t.status in ('pending', 'in_progress')
      and leader.user_id = auth.uid()
      and participant.role = 'musician'
      and lower(trim(participant.main_instrument)) = lower(trim(t.instrument))
 ));

-- The RPC is the only write path for a leader. It validates the task, part,
-- participant and instrument together before changing the existing assignment.
create or replace function public.assign_delegated_official_part(target_task_id uuid, target_membership_id uuid, target_part_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare task_row public.section_leader_assignment_tasks%rowtype;
begin
  select * into task_row from public.section_leader_assignment_tasks where id = target_task_id for update;
  if not found or task_row.status not in ('pending', 'in_progress') then raise exception 'Task is not active'; end if;
  if exists (
    select 1 from public.concerts c join public.ensembles e on e.id = c.ensemble_id
    where c.id = task_row.concert_id and (c.archived_at is not null or e.archived_at is not null)
  ) then raise exception 'Archived ensembles and concerts are read-only'; end if;
  if not exists (select 1 from public.ensemble_memberships m where m.id = task_row.leader_membership_id and m.user_id = auth.uid()) then raise exception 'Task access denied'; end if;
  if not exists (
    select 1 from public.concert_participants cp join public.ensemble_memberships m on m.id = cp.membership_id
    where cp.concert_id = task_row.concert_id and m.id = target_membership_id and m.role = 'musician'
      and lower(trim(m.main_instrument)) = lower(trim(task_row.instrument))
  ) then raise exception 'Participant is not eligible for this section task'; end if;
  if target_part_id is not null and not exists (
    select 1 from public.official_piece_parts op where op.id = target_part_id and op.piece_id = task_row.piece_id
      and lower(trim(op.instrument)) = lower(trim(task_row.instrument))
  ) then raise exception 'Official part is not eligible for this section task'; end if;
  if target_part_id is null then
    delete from public.official_part_assignments where piece_id = task_row.piece_id and membership_id = target_membership_id;
  else
    insert into public.official_part_assignments(piece_id, membership_id, official_part_id, assigned_by, assigned_at)
      values (task_row.piece_id, target_membership_id, target_part_id, auth.uid(), now())
    on conflict (piece_id, membership_id) do update set official_part_id = excluded.official_part_id, assigned_by = excluded.assigned_by, assigned_at = excluded.assigned_at;
  end if;
  update public.section_leader_assignment_tasks set status = 'in_progress', updated_at = now() where id = task_row.id and status = 'pending';
end;
$$;

create or replace function public.complete_section_leader_assignment_task(target_task_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from public.section_leader_assignment_tasks t
    join public.concerts c on c.id = t.concert_id join public.ensembles e on e.id = c.ensemble_id
    where t.id = target_task_id and (c.archived_at is not null or e.archived_at is not null)
  ) then raise exception 'Archived ensembles and concerts are read-only'; end if;
  update public.section_leader_assignment_tasks t set status = 'completed', completed_at = now(), updated_at = now()
  where t.id = target_task_id and t.status in ('pending', 'in_progress') and exists (
    select 1 from public.ensemble_memberships m where m.id = t.leader_membership_id and m.user_id = auth.uid()
  );
  if not found then raise exception 'Active task access denied'; end if;
end;
$$;
grant execute on function public.assign_delegated_official_part(uuid, uuid, uuid) to authenticated;
grant execute on function public.complete_section_leader_assignment_task(uuid) to authenticated;
