-- Recovery for the partially applied task-seen migration. This is migration
-- maintenance only: normal user-facing RLS and task-update authorization are
-- not changed.

alter table public.section_leader_assignment_tasks
  add column if not exists due_at timestamptz,
  add column if not exists leader_seen_at timestamptz;

-- The existing enforce_section_leader_task_update trigger correctly rejects a
-- migration backfill because no end user owns every historical row. Disable
-- only user triggers for this single maintenance UPDATE and always re-enable
-- them before the migration completes. PostgreSQL DDL is transactional, so a
-- failed block also rolls the trigger state back.
do $$
begin
  alter table public.section_leader_assignment_tasks disable trigger user;
  update public.section_leader_assignment_tasks
  set leader_seen_at = created_at
  where leader_seen_at is null;
  alter table public.section_leader_assignment_tasks enable trigger user;
exception when others then
  alter table public.section_leader_assignment_tasks enable trigger user;
  raise;
end;
$$;

-- Restore the runtime rule after the maintenance backfill. A section leader
-- may mark their own task seen, but cannot alter its scope, delegatee, or due
-- date; normal active-task status transitions remain enforced.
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
  if new.status = old.status and new.completed_at is not distinct from old.completed_at then
    return new; -- leader_seen_at / updated_at only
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

create or replace function public.mark_section_leader_task_seen(target_task_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.section_leader_assignment_tasks t
  set leader_seen_at = coalesce(t.leader_seen_at, now()), updated_at = now()
  where t.id = target_task_id
    and t.status in ('pending', 'in_progress')
    and public.is_section_leader_task_assignee(t.id);
end;
$$;

grant execute on function public.mark_section_leader_task_seen(uuid) to authenticated;

alter table public.section_leader_assignment_tasks enable trigger user;
