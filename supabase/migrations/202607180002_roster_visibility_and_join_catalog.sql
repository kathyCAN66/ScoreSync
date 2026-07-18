-- Correct roster visibility and leadership values, and expose a catalog only
-- after an active join code has been validated.

update public.ensemble_memberships
set leadership_title = null
where leadership_title = 'principal';

alter table public.ensemble_memberships
  drop constraint if exists ensemble_memberships_leadership_title_check,
  add constraint ensemble_memberships_leadership_title_check
    check (leadership_title is null or leadership_title = 'section_leader');

-- Members may read profiles only when they share at least one ensemble. This
-- supports names in the roster without granting access outside that boundary.
drop policy if exists "profiles readable by shared ensemble members" on public.profiles;
drop policy if exists "profiles read own" on public.profiles;
drop policy if exists "profiles read own or ensemble directors" on public.profiles;
create policy "profiles readable by shared ensemble members" on public.profiles
  for select using (
    id = auth.uid()
    or exists (
      select 1
      from public.ensemble_memberships as mine
      join public.ensemble_memberships as theirs
        on theirs.ensemble_id = mine.ensemble_id
      where mine.user_id = auth.uid()
        and theirs.user_id = profiles.id
    )
  );

create or replace function public.get_join_ensemble_catalog_by_code(code_input text)
returns table(join_status text, ensemble_id uuid, ensemble_name text, instrument_id uuid, instrument_name text, is_default boolean)
language plpgsql security definer set search_path = public as $$
declare
  caller_id uuid := auth.uid();
  target_ensemble_id uuid;
  target_ensemble_name text;
begin
  if caller_id is null or not exists (
    select 1 from public.profiles where id = caller_id and role = 'musician'
  ) then
    return query select 'not_allowed'::text, null::uuid, null::text, null::uuid, null::text, null::boolean;
    return;
  end if;

  select id, name into target_ensemble_id, target_ensemble_name
  from public.ensembles
  where join_code = upper(trim(code_input)) and join_code_expires_at > now();
  if not found then
    return query select 'invalid_code'::text, null::uuid, null::text, null::uuid, null::text, null::boolean;
    return;
  end if;

  return query
    select 'valid'::text, target_ensemble_id, target_ensemble_name, instrument.id, instrument.name, instrument.is_default
    from public.ensemble_instruments as instrument
    where instrument.ensemble_id = target_ensemble_id
    order by instrument.name;
end;
$$;
revoke all on function public.get_join_ensemble_catalog_by_code(text) from public;
grant execute on function public.get_join_ensemble_catalog_by_code(text) to authenticated;

-- Musicians can change only their own main instrument, and only to an entry in
-- this ensemble's catalog. This deliberately does not grant table UPDATE RLS.
create or replace function public.update_my_ensemble_main_instrument(
  target_ensemble_id uuid,
  main_instrument_input text
)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  normalized_instrument text := trim(main_instrument_input);
begin
  if auth.uid() is null or normalized_instrument = '' then
    return false;
  end if;
  if not exists (
    select 1 from public.ensemble_memberships
    where ensemble_id = target_ensemble_id and user_id = auth.uid() and role = 'musician'
  ) or not exists (
    select 1 from public.ensemble_instruments
    where ensemble_id = target_ensemble_id and name = normalized_instrument
  ) then
    return false;
  end if;
  update public.ensemble_memberships
  set main_instrument = normalized_instrument
  where ensemble_id = target_ensemble_id and user_id = auth.uid() and role = 'musician';
  return true;
end;
$$;
revoke all on function public.update_my_ensemble_main_instrument(uuid, text) from public;
grant execute on function public.update_my_ensemble_main_instrument(uuid, text) to authenticated;
