-- One active, expiring join code per ensemble and a safe self-service join RPC.

alter table public.ensembles
  add column if not exists join_code text,
  add column if not exists join_code_expires_at timestamptz;

create unique index if not exists ensembles_join_code_unique_idx
  on public.ensembles (join_code)
  where join_code is not null;

create or replace function public.join_ensemble_by_code(code_input text)
returns table(status text, ensemble_id uuid, ensemble_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  target_ensemble public.ensembles%rowtype;
  inserted_count integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'musician'
  ) then
    return query select 'not_allowed'::text, null::uuid, null::text;
    return;
  end if;

  select * into target_ensemble
  from public.ensembles
  where join_code = upper(trim(code_input))
    and join_code_expires_at > now();

  if not found then
    return query select 'invalid_code'::text, null::uuid, null::text;
    return;
  end if;

  insert into public.ensemble_memberships (ensemble_id, user_id, role)
  values (target_ensemble.id, auth.uid(), 'musician')
  on conflict (ensemble_id, user_id) do nothing;
  get diagnostics inserted_count = row_count;

  if inserted_count = 0 then
    return query select 'already_member'::text, target_ensemble.id, target_ensemble.name;
  else
    return query select 'joined'::text, target_ensemble.id, target_ensemble.name;
  end if;
end;
$$;

revoke all on function public.join_ensemble_by_code(text) from public;
grant execute on function public.join_ensemble_by_code(text) to authenticated;
