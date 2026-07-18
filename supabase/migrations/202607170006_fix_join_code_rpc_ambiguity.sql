-- Replace the join RPC with unambiguous output and table names.

drop function if exists public.join_ensemble_by_code(text);

create function public.join_ensemble_by_code(code_input text)
returns table(join_status text, joined_ensemble_id uuid, joined_ensemble_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  target_ensemble_id uuid;
  target_ensemble_name text;
  inserted_count integer;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.role = 'musician'
  ) then
    return query select 'not_allowed'::text, null::uuid, null::text;
    return;
  end if;

  select ensemble.id, ensemble.name
    into target_ensemble_id, target_ensemble_name
  from public.ensembles as ensemble
  where ensemble.join_code = upper(trim(code_input))
    and ensemble.join_code_expires_at > now();

  if not found then
    return query select 'invalid_code'::text, null::uuid, null::text;
    return;
  end if;

  insert into public.ensemble_memberships as membership (ensemble_id, user_id, role)
  values (target_ensemble_id, auth.uid(), 'musician')
  on conflict (ensemble_id, user_id) do nothing;
  get diagnostics inserted_count = row_count;

  if inserted_count = 0 then
    return query select 'already_member'::text, target_ensemble_id, target_ensemble_name;
  end if;

  return query select 'joined'::text, target_ensemble_id, target_ensemble_name;
end;
$$;

revoke all on function public.join_ensemble_by_code(text) from public;
grant execute on function public.join_ensemble_by_code(text) to authenticated;
