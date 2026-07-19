-- Pending join requests remain roster claims until a director approves them.
-- These functions intentionally expose only the caller's own requests and a
-- director's currently pending requests for one ensemble.

create or replace function public.list_my_ensemble_requests()
returns table(
  id uuid,
  ensemble_id uuid,
  ensemble_name text,
  grade text,
  main_instrument text,
  source text,
  claim_status text,
  created_at timestamptz
)
language sql security definer set search_path = public as $$
  select record.id, record.ensemble_id, ensemble.name, record.grade,
    record.main_instrument, record.source, record.claim_status, record.created_at
  from public.ensemble_roster_records as record
  join public.ensembles as ensemble on ensemble.id = record.ensemble_id
  where record.claimed_user_id = auth.uid()
    and record.claim_status in ('pending', 'rejected')
  order by record.created_at desc;
$$;
revoke all on function public.list_my_ensemble_requests() from public;
grant execute on function public.list_my_ensemble_requests() to authenticated;

-- Keep the existing individual review workflow, but report a concurrent
-- membership as invalid instead of marking the claim approved.
create or replace function public.review_ensemble_roster_claim(record_id_input uuid, approve_input boolean)
returns text language plpgsql security definer set search_path = public as $$
declare
  record_row public.ensemble_roster_records%rowtype;
  reviewer_id uuid := auth.uid();
begin
  select * into record_row from public.ensemble_roster_records where id = record_id_input for update;
  if record_row.id is null or not exists (
    select 1 from public.ensemble_memberships
    where ensemble_id = record_row.ensemble_id and user_id = reviewer_id and role = 'director'
  ) then return 'not_allowed'; end if;
  if record_row.claim_status <> 'pending' or record_row.claimed_user_id is null then return 'not_pending'; end if;
  if approve_input then
    if exists (
      select 1 from public.ensemble_memberships
      where ensemble_id = record_row.ensemble_id and user_id = record_row.claimed_user_id
    ) then return 'invalid_member'; end if;
    insert into public.ensemble_memberships (ensemble_id, user_id, role, grade, main_instrument)
    values (record_row.ensemble_id, record_row.claimed_user_id, 'musician', record_row.grade, record_row.main_instrument);
    update public.ensemble_roster_records set claim_status = 'approved', reviewed_by = reviewer_id, reviewed_at = now() where id = record_row.id;
    return 'approved';
  end if;
  update public.ensemble_roster_records set claim_status = 'rejected', reviewed_by = reviewer_id, reviewed_at = now() where id = record_row.id;
  return 'rejected';
end;
$$;

create or replace function public.approve_pending_ensemble_roster_claims(target_ensemble_id uuid)
returns table(record_id uuid, status text)
language plpgsql security definer set search_path = public as $$
declare
  pending_record record;
  review_status text;
begin
  if not exists (
    select 1 from public.ensemble_memberships
    where ensemble_id = target_ensemble_id and user_id = auth.uid() and role = 'director'
  ) then
    raise exception 'Director access required';
  end if;

  for pending_record in
    select id from public.ensemble_roster_records
    where ensemble_id = target_ensemble_id and claim_status = 'pending'
    order by created_at
  loop
    review_status := public.review_ensemble_roster_claim(pending_record.id, true);
    record_id := pending_record.id;
    status := review_status;
    return next;
  end loop;
end;
$$;
revoke all on function public.approve_pending_ensemble_roster_claims(uuid) from public;
grant execute on function public.approve_pending_ensemble_roster_claims(uuid) to authenticated;
