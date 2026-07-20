-- Ensemble roster foundation: roster attributes are scoped to a membership,
-- never to a user's global profile.

-- Fresh replays normally start with `instrument` from the library migration,
-- while partially replayed/legacy schemas may already have `main_instrument`.
-- Never overwrite either column when both exist.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'ensemble_memberships'
      and column_name = 'instrument'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'ensemble_memberships'
      and column_name = 'main_instrument'
  ) then
    alter table public.ensemble_memberships rename column instrument to main_instrument;
  end if;
end;
$$;

alter table public.ensemble_memberships
  add column if not exists grade text,
  add column if not exists leadership_title text;

-- Earlier builds represented a section leader as a membership role. Keep those
-- people as musicians while preserving the title on the membership.
update public.ensemble_memberships
set role = 'musician', leadership_title = 'section_leader'
where role = 'section_leader';

alter table public.ensemble_memberships
  drop constraint if exists ensemble_memberships_role_check,
  add constraint ensemble_memberships_role_check check (role in ('director', 'musician')),
  drop constraint if exists ensemble_memberships_leadership_title_check,
  add constraint ensemble_memberships_leadership_title_check
    check (leadership_title is null or leadership_title in ('section_leader', 'principal')),
  drop constraint if exists ensemble_memberships_grade_not_blank,
  add constraint ensemble_memberships_grade_not_blank
    check (grade is null or char_length(trim(grade)) between 1 and 32),
  drop constraint if exists ensemble_memberships_main_instrument_not_blank,
  add constraint ensemble_memberships_main_instrument_not_blank
    check (main_instrument is null or char_length(trim(main_instrument)) between 1 and 120);

create table if not exists public.ensemble_instruments (
  id uuid primary key default gen_random_uuid(),
  ensemble_id uuid not null references public.ensembles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (ensemble_id, name)
);

create index if not exists ensemble_instruments_ensemble_name_idx
  on public.ensemble_instruments (ensemble_id, name);

-- All ensembles receive the standard catalog. Existing roster values are also
-- retained as custom catalog entries so no membership data is invalidated.
insert into public.ensemble_instruments (ensemble_id, name, is_default)
select ensemble.id, instrument.name, true
from public.ensembles as ensemble
cross join (
  values
    ('Flute'), ('Oboe'), ('Bassoon'), ('Clarinet'), ('Bass Clarinet'),
    ('Alto Sax'), ('Tenor Sax'), ('Bari Sax'), ('Trumpet'), ('Horn'),
    ('Trombone'), ('Euphonium'), ('Tuba'), ('Percussion'), ('Violin'),
    ('Viola'), ('Cello'), ('String Bass'), ('Harp'), ('Piano'),
    ('Voice: Soprano'), ('Voice: Alto'), ('Voice: Tenor'), ('Voice: Bass')
) as instrument(name)
on conflict (ensemble_id, name) do nothing;

insert into public.ensemble_instruments (ensemble_id, name, is_default)
select ensemble_id, trim(main_instrument), false
from public.ensemble_memberships
where main_instrument is not null and trim(main_instrument) <> ''
on conflict (ensemble_id, name) do nothing;

create or replace function public.add_default_ensemble_instruments()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.ensemble_instruments (ensemble_id, name, is_default)
  select new.id, instrument.name, true
  from (values
    ('Flute'), ('Oboe'), ('Bassoon'), ('Clarinet'), ('Bass Clarinet'),
    ('Alto Sax'), ('Tenor Sax'), ('Bari Sax'), ('Trumpet'), ('Horn'),
    ('Trombone'), ('Euphonium'), ('Tuba'), ('Percussion'), ('Violin'),
    ('Viola'), ('Cello'), ('String Bass'), ('Harp'), ('Piano'),
    ('Voice: Soprano'), ('Voice: Alto'), ('Voice: Tenor'), ('Voice: Bass')
  ) as instrument(name);
  return new;
end;
$$;

drop trigger if exists ensembles_add_default_instruments on public.ensembles;
create trigger ensembles_add_default_instruments
  after insert on public.ensembles
  for each row execute function public.add_default_ensemble_instruments();

alter table public.ensemble_memberships
  drop constraint if exists ensemble_memberships_main_instrument_fkey,
  add constraint ensemble_memberships_main_instrument_fkey
    foreign key (ensemble_id, main_instrument)
    references public.ensemble_instruments (ensemble_id, name);

alter table public.ensemble_instruments enable row level security;
grant select, insert, update, delete on public.ensemble_instruments to authenticated;

drop policy if exists "members can read ensemble instruments" on public.ensemble_instruments;
create policy "members can read ensemble instruments" on public.ensemble_instruments
  for select using (public.is_ensemble_member(ensemble_id));
drop policy if exists "directors can manage ensemble instruments" on public.ensemble_instruments;
create policy "directors can manage ensemble instruments" on public.ensemble_instruments
  for all using (public.is_ensemble_director(ensemble_id))
  with check (public.is_ensemble_director(ensemble_id));

-- Replace the join RPC so roster details are captured atomically and validated
-- against the target ensemble's catalog.
drop function if exists public.join_ensemble_by_code(text);
drop function if exists public.join_ensemble_by_code(text, text, text);
create function public.join_ensemble_by_code(
  code_input text,
  grade_input text,
  main_instrument_input text
)
returns table(join_status text, joined_ensemble_id uuid, joined_ensemble_name text)
language plpgsql security definer set search_path = public as $$
declare
  caller_id uuid := auth.uid();
  target_ensemble_id uuid;
  target_ensemble_name text;
  normalized_grade text := trim(grade_input);
  normalized_instrument text := trim(main_instrument_input);
  inserted_count integer;
begin
  if caller_id is null or not exists (
    select 1 from public.profiles as caller_profile
    where caller_profile.id = caller_id and caller_profile.role = 'musician'
  ) then
    return query select 'not_allowed'::text, null::uuid, null::text;
    return;
  end if;

  select ensemble.id, ensemble.name into target_ensemble_id, target_ensemble_name
  from public.ensembles as ensemble
  where ensemble.join_code = upper(trim(code_input))
    and ensemble.join_code_expires_at > now();
  if not found then
    return query select 'invalid_code'::text, null::uuid, null::text;
    return;
  end if;

  if normalized_grade = '' or normalized_instrument = '' or not exists (
    select 1 from public.ensemble_instruments
    where ensemble_id = target_ensemble_id and name = normalized_instrument
  ) then
    return query select 'invalid_roster_details'::text, target_ensemble_id, target_ensemble_name;
    return;
  end if;

  insert into public.ensemble_memberships (ensemble_id, user_id, role, grade, main_instrument)
  values (target_ensemble_id, caller_id, 'musician', normalized_grade, normalized_instrument)
  on conflict (ensemble_id, user_id) do nothing;
  get diagnostics inserted_count = row_count;
  if inserted_count = 0 then
    return query select 'already_member'::text, target_ensemble_id, target_ensemble_name;
    return;
  end if;
  return query select 'joined'::text, target_ensemble_id, target_ensemble_name;
end;
$$;
revoke all on function public.join_ensemble_by_code(text, text, text) from public;
grant execute on function public.join_ensemble_by_code(text, text, text) to authenticated;
