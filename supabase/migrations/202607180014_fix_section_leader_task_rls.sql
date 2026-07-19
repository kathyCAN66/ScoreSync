-- Correct task RLS: INSERT must authorize from the proposed row's concert,
-- piece, leader, and instrument, rather than looking up the row by id before
-- it exists. This replaces the original broad FOR ALL policy.

create or replace function public.can_create_section_leader_task(
  target_concert_id uuid,
  target_piece_id uuid,
  target_leader_membership_id uuid,
  target_instrument text,
  target_delegated_by uuid
)
returns boolean language sql stable security definer set search_path = public as $$
  select target_delegated_by = auth.uid()
    and exists (
      select 1
      from public.concerts c
      join public.pieces p on p.id = target_piece_id and p.concert_id = c.id
      join public.ensemble_memberships director on director.ensemble_id = c.ensemble_id
      join public.ensemble_memberships leader on leader.id = target_leader_membership_id
      where c.id = target_concert_id
        and director.user_id = auth.uid()
        and director.role = 'director'
        and leader.ensemble_id = c.ensemble_id
        and leader.role = 'musician'
        and leader.leadership_title = 'section_leader'
        and lower(trim(coalesce(leader.main_instrument, ''))) = lower(trim(target_instrument))
    );
$$;

create or replace function public.is_section_leader_task_assignee(target_task_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.section_leader_assignment_tasks t
    join public.ensemble_memberships leader on leader.id = t.leader_membership_id
    where t.id = target_task_id
      and leader.user_id = auth.uid()
      and leader.role = 'musician'
      and leader.leadership_title = 'section_leader'
      and lower(trim(coalesce(leader.main_instrument, ''))) = lower(trim(t.instrument))
  );
$$;

-- Leaders may only make status progress on their own task. Directors retain
-- their existing ability to reassign, revoke, override, or complete a task.
create or replace function public.enforce_section_leader_task_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_ensemble_director((select ensemble_id from public.concerts where id = old.concert_id)) then
    return new;
  end if;

  if not public.is_section_leader_task_assignee(old.id) then
    raise exception 'Task update access denied';
  end if;
  if new.concert_id is distinct from old.concert_id
    or new.piece_id is distinct from old.piece_id
    or new.instrument is distinct from old.instrument
    or new.leader_membership_id is distinct from old.leader_membership_id
    or new.delegated_by is distinct from old.delegated_by
    or new.due_at is distinct from old.due_at
    or new.created_at is distinct from old.created_at then
    raise exception 'Section leaders may not change task scope or delegation details';
  end if;
  if old.status not in ('pending', 'in_progress') or new.status not in ('in_progress', 'completed') then
    raise exception 'Section leaders may only progress an active task';
  end if;
  if (new.status = 'completed' and new.completed_at is null)
    or (new.status = 'in_progress' and new.completed_at is not null) then
    raise exception 'Invalid task completion state';
  end if;
  return new;
end;
$$;

drop trigger if exists section_leader_assignment_tasks_enforce_update on public.section_leader_assignment_tasks;
create trigger section_leader_assignment_tasks_enforce_update
  before update on public.section_leader_assignment_tasks
  for each row execute function public.enforce_section_leader_task_update();

drop policy if exists "directors manage section leader tasks" on public.section_leader_assignment_tasks;
drop policy if exists "leaders read their own section tasks" on public.section_leader_assignment_tasks;

create policy "directors read section leader tasks in their ensemble"
  on public.section_leader_assignment_tasks for select to authenticated
  using (public.can_manage_section_leader_task(id));
create policy "directors create section leader tasks in their ensemble"
  on public.section_leader_assignment_tasks for insert to authenticated
  with check (public.can_create_section_leader_task(concert_id, piece_id, leader_membership_id, instrument, delegated_by));
create policy "directors update section leader tasks in their ensemble"
  on public.section_leader_assignment_tasks for update to authenticated
  using (public.can_manage_section_leader_task(id))
  with check (public.can_manage_section_leader_task(id));
create policy "directors delete section leader tasks in their ensemble"
  on public.section_leader_assignment_tasks for delete to authenticated
  using (public.can_manage_section_leader_task(id));
create policy "section leaders read their own delegated tasks"
  on public.section_leader_assignment_tasks for select to authenticated
  using (public.is_section_leader_task_assignee(id));
create policy "section leaders update their own delegated tasks"
  on public.section_leader_assignment_tasks for update to authenticated
  using (public.is_section_leader_task_assignee(id))
  with check (public.is_section_leader_task_assignee(id));
