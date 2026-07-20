-- Imported names are roster records, not memberships. A musician must be
-- confirmed by a director before a record grants ensemble access.
-- This migration was historically applied to Preview databases that already
-- contained this table. Keep the original declaration for fresh replays, then
-- converge an existing table on the same required columns and constraints.
create table if not exists public.ensemble_roster_records (
  id uuid primary key default gen_random_uuid(),
  ensemble_id uuid not null references public.ensembles(id) on delete cascade,
  student_name text not null check (char_length(trim(student_name)) between 1 and 160),
  normalized_name text not null,
  grade text not null check (char_length(trim(grade)) between 1 and 32),
  main_instrument text not null,
  source text not null check (source in ('imported', 'unlisted')),
  claim_status text not null default 'unclaimed' check (claim_status in ('unclaimed', 'pending', 'approved', 'rejected')),
  claimed_user_id uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ensemble_id, normalized_name),
  foreign key (ensemble_id, main_instrument)
    references public.ensemble_instruments (ensemble_id, name)
    on update cascade
);

alter table public.ensemble_roster_records
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists ensemble_id uuid,
  add column if not exists student_name text,
  add column if not exists normalized_name text,
  add column if not exists grade text,
  add column if not exists main_instrument text,
  add column if not exists source text,
  add column if not exists claim_status text default 'unclaimed',
  add column if not exists claimed_user_id uuid,
  add column if not exists claimed_at timestamptz,
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_at timestamptz,
  add column if not exists created_at timestamptz default now(),
  add column if not exists updated_at timestamptz default now();

alter table public.ensemble_roster_records
  alter column id set default gen_random_uuid(),
  alter column claim_status set default 'unclaimed',
  alter column created_at set default now(),
  alter column updated_at set default now(),
  alter column ensemble_id set not null,
  alter column student_name set not null,
  alter column normalized_name set not null,
  alter column grade set not null,
  alter column main_instrument set not null,
  alter column source set not null,
  alter column claim_status set not null,
  alter column created_at set not null,
  alter column updated_at set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ensemble_roster_records'::regclass
      and conname = 'ensemble_roster_records_pkey'
  ) then
    alter table public.ensemble_roster_records
      add constraint ensemble_roster_records_pkey primary key (id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ensemble_roster_records'::regclass
      and conname = 'ensemble_roster_records_student_name_check'
  ) then
    alter table public.ensemble_roster_records
      add constraint ensemble_roster_records_student_name_check
      check (char_length(trim(student_name)) between 1 and 160);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ensemble_roster_records'::regclass
      and conname = 'ensemble_roster_records_grade_check'
  ) then
    alter table public.ensemble_roster_records
      add constraint ensemble_roster_records_grade_check
      check (char_length(trim(grade)) between 1 and 32);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ensemble_roster_records'::regclass
      and conname = 'ensemble_roster_records_source_check'
  ) then
    alter table public.ensemble_roster_records
      add constraint ensemble_roster_records_source_check
      check (source in ('imported', 'unlisted'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ensemble_roster_records'::regclass
      and conname = 'ensemble_roster_records_claim_status_check'
  ) then
    alter table public.ensemble_roster_records
      add constraint ensemble_roster_records_claim_status_check
      check (claim_status in ('unclaimed', 'pending', 'approved', 'rejected'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ensemble_roster_records'::regclass
      and conname = 'ensemble_roster_records_ensemble_id_normalized_name_key'
  ) then
    alter table public.ensemble_roster_records
      add constraint ensemble_roster_records_ensemble_id_normalized_name_key
      unique (ensemble_id, normalized_name);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ensemble_roster_records'::regclass
      and conname = 'ensemble_roster_records_ensemble_id_fkey'
  ) then
    alter table public.ensemble_roster_records
      add constraint ensemble_roster_records_ensemble_id_fkey
      foreign key (ensemble_id) references public.ensembles(id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ensemble_roster_records'::regclass
      and conname = 'ensemble_roster_records_claimed_user_id_fkey'
  ) then
    alter table public.ensemble_roster_records
      add constraint ensemble_roster_records_claimed_user_id_fkey
      foreign key (claimed_user_id) references public.profiles(id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ensemble_roster_records'::regclass
      and conname = 'ensemble_roster_records_reviewed_by_fkey'
  ) then
    alter table public.ensemble_roster_records
      add constraint ensemble_roster_records_reviewed_by_fkey
      foreign key (reviewed_by) references public.profiles(id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ensemble_roster_records'::regclass
      and conname = 'ensemble_roster_records_ensemble_id_main_instrument_fkey'
  ) then
    alter table public.ensemble_roster_records
      add constraint ensemble_roster_records_ensemble_id_main_instrument_fkey
      foreign key (ensemble_id, main_instrument)
      references public.ensemble_instruments (ensemble_id, name)
      on update cascade;
  end if;
end;
$$;

create index if not exists ensemble_roster_records_ensemble_claim_idx
  on public.ensemble_roster_records (ensemble_id, claim_status);
create index if not exists ensemble_roster_records_claimed_user_idx
  on public.ensemble_roster_records (claimed_user_id) where claimed_user_id is not null;

drop trigger if exists roster_records_updated_at on public.ensemble_roster_records;
create trigger roster_records_updated_at before update on public.ensemble_roster_records
  for each row execute function public.set_updated_at();

alter table public.ensemble_roster_records enable row level security;
grant select, insert, update, delete on public.ensemble_roster_records to authenticated;

drop policy if exists "directors can manage ensemble roster records" on public.ensemble_roster_records;
create policy "directors can manage ensemble roster records" on public.ensemble_roster_records
  for all using (public.is_ensemble_director(ensemble_id))
  with check (public.is_ensemble_director(ensemble_id));

create or replace function public.normalize_roster_name(input_name text)
returns text language sql immutable strict as $$
  select lower(regexp_replace(trim(input_name), '\s+', ' ', 'g'));
$$;

-- This preserves the join-code check and creates a pending claim only. It does
-- not create a membership, so a name match is never treated as proof of identity.
drop function if exists public.join_ensemble_by_code(text, text, text);
create function public.join_ensemble_by_code(
  code_input text,
  grade_input text,
  main_instrument_input text
)
returns table(join_status text, joined_ensemble_id uuid, joined_ensemble_name text)
language plpgsql security definer set search_path = public as $$
declare
  target_ensemble_id uuid;
  target_ensemble_name text;
  caller_id uuid := auth.uid();
  caller_name text;
  normalized_grade text := trim(grade_input);
  normalized_instrument text := trim(main_instrument_input);
  matching_record_id uuid;
  existing_claim_status text;
  existing_claim_user uuid;
begin
  select id, name into target_ensemble_id, target_ensemble_name
  from ensembles
  where join_code = upper(trim(code_input)) and join_code_expires_at > now();
  if target_ensemble_id is null then return query select 'invalid_code', null::uuid, null::text; return; end if;
  if caller_id is null then return query select 'not_allowed', target_ensemble_id, target_ensemble_name; return; end if;
  if exists (select 1 from ensemble_memberships where ensemble_id = target_ensemble_id and user_id = caller_id and role = 'director') then
    return query select 'not_allowed', target_ensemble_id, target_ensemble_name; return;
  end if;
  if exists (select 1 from ensemble_memberships where ensemble_id = target_ensemble_id and user_id = caller_id) then
    return query select 'already_member', target_ensemble_id, target_ensemble_name; return;
  end if;
  if normalized_grade = '' or normalized_instrument = '' or not exists (
    select 1 from ensemble_instruments where ensemble_id = target_ensemble_id and name = normalized_instrument
  ) then return query select 'invalid_roster_details', target_ensemble_id, target_ensemble_name; return; end if;

  select name into caller_name from profiles where id = caller_id;
  if caller_name is null or trim(caller_name) = '' then return query select 'not_allowed', target_ensemble_id, target_ensemble_name; return; end if;

  select id into matching_record_id from ensemble_roster_records
  where ensemble_id = target_ensemble_id and normalized_name = normalize_roster_name(caller_name) and claim_status = 'unclaimed'
  for update;
  if matching_record_id is not null then
    update ensemble_roster_records set claim_status = 'pending', claimed_user_id = caller_id, claimed_at = now()
    where id = matching_record_id;
  else
    select claim_status, claimed_user_id into existing_claim_status, existing_claim_user
    from ensemble_roster_records where ensemble_id = target_ensemble_id and normalized_name = normalize_roster_name(caller_name);
    if existing_claim_status is not null and existing_claim_user = caller_id and existing_claim_status = 'pending' then
      return query select 'claim_pending', target_ensemble_id, target_ensemble_name; return;
    end if;
    if existing_claim_status is not null then
      return query select 'claim_unavailable', target_ensemble_id, target_ensemble_name; return;
    end if;
    insert into ensemble_roster_records (ensemble_id, student_name, normalized_name, grade, main_instrument, source, claim_status, claimed_user_id, claimed_at)
    values (target_ensemble_id, trim(caller_name), normalize_roster_name(caller_name), normalized_grade, normalized_instrument, 'unlisted', 'pending', caller_id, now());
  end if;
  return query select 'claim_pending', target_ensemble_id, target_ensemble_name;
end;
$$;
revoke all on function public.join_ensemble_by_code(text, text, text) from public;
grant execute on function public.join_ensemble_by_code(text, text, text) to authenticated;

create or replace function public.review_ensemble_roster_claim(record_id_input uuid, approve_input boolean)
returns text language plpgsql security definer set search_path = public as $$
declare
  record_row ensemble_roster_records%rowtype;
  reviewer_id uuid := auth.uid();
begin
  select * into record_row from ensemble_roster_records where id = record_id_input for update;
  if record_row.id is null or not exists (
    select 1 from ensemble_memberships where ensemble_id = record_row.ensemble_id and user_id = reviewer_id and role = 'director'
  ) then return 'not_allowed'; end if;
  if record_row.claim_status <> 'pending' or record_row.claimed_user_id is null then return 'not_pending'; end if;
  if approve_input then
    insert into ensemble_memberships (ensemble_id, user_id, role, grade, main_instrument)
    values (record_row.ensemble_id, record_row.claimed_user_id, 'musician', record_row.grade, record_row.main_instrument)
    on conflict (ensemble_id, user_id) do nothing;
    update ensemble_roster_records set claim_status = 'approved', reviewed_by = reviewer_id, reviewed_at = now() where id = record_row.id;
    return 'approved';
  end if;
  update ensemble_roster_records set claim_status = 'rejected', reviewed_by = reviewer_id, reviewed_at = now() where id = record_row.id;
  return 'rejected';
end;
$$;
revoke all on function public.review_ensemble_roster_claim(uuid, boolean) from public;
grant execute on function public.review_ensemble_roster_claim(uuid, boolean) to authenticated;
