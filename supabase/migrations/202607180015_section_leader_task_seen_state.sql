-- Per-task seen state belongs to the delegated task, not an in-memory badge.
-- Existing work is marked seen so the badge starts with tasks delegated after
-- this rollout (or reassigned after it).
alter table public.section_leader_assignment_tasks
  add column if not exists leader_seen_at timestamptz;

update public.section_leader_assignment_tasks
set leader_seen_at = created_at
where leader_seen_at is null;

-- Permit the constrained task-seen update performed by the leader-only RPC;
-- retain the existing prohibition on a leader changing task scope or status
-- except through normal active-task progress.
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
