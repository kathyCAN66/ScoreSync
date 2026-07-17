-- ScoreSync library persistence. Apply with the Supabase CLI or SQL editor.
-- Auth users are owned by Supabase Auth; this migration only references them.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null,
  role text not null check (role in ('director', 'musician')),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Existing ScoreSync projects may already have the original profiles table.
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

create table if not exists public.ensembles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 160),
  description text not null default '',
  cover_color text,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ensemble_memberships (
  id uuid primary key default gen_random_uuid(),
  ensemble_id uuid not null references public.ensembles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('director', 'musician', 'section_leader')),
  instrument text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ensemble_id, user_id)
);

create table if not exists public.concerts (
  id uuid primary key default gen_random_uuid(),
  ensemble_id uuid not null references public.ensembles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  date date,
  venue text,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pieces (
  id uuid primary key default gen_random_uuid(),
  concert_id uuid not null references public.concerts(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 240),
  composer text,
  arranger text,
  instrument text,
  notes text,
  page_count integer not null default 0 check (page_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  ensemble_id uuid not null references public.ensembles(id) on delete cascade,
  concert_id uuid references public.concerts(id) on delete set null,
  piece_id uuid references public.pieces(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  type text not null check (type in ('piece_added', 'concert_created', 'member_joined', 'version_uploaded', 'annotation_added')),
  description text not null,
  created_at timestamptz not null default now()
);

create index if not exists ensemble_memberships_user_ensemble_idx on public.ensemble_memberships (user_id, ensemble_id);
create index if not exists concerts_ensemble_created_idx on public.concerts (ensemble_id, created_at desc);
create index if not exists pieces_concert_created_idx on public.pieces (concert_id, created_at desc);
create index if not exists activity_events_ensemble_created_idx on public.activity_events (ensemble_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.is_ensemble_member(target_ensemble_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.ensemble_memberships
    where ensemble_id = target_ensemble_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_ensemble_director(target_ensemble_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.ensemble_memberships
    where ensemble_id = target_ensemble_id and user_id = auth.uid() and role = 'director'
  );
$$;

create or replace function public.add_ensemble_owner_membership()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.ensemble_memberships (ensemble_id, user_id, role)
  values (new.id, new.owner_id, 'director');
  return new;
end;
$$;

drop trigger if exists ensembles_add_owner_membership on public.ensembles;
create trigger ensembles_add_owner_membership
  after insert on public.ensembles
  for each row execute function public.add_ensemble_owner_membership();

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists ensembles_updated_at on public.ensembles;
create trigger ensembles_updated_at before update on public.ensembles for each row execute function public.set_updated_at();
drop trigger if exists memberships_updated_at on public.ensemble_memberships;
create trigger memberships_updated_at before update on public.ensemble_memberships for each row execute function public.set_updated_at();
drop trigger if exists concerts_updated_at on public.concerts;
create trigger concerts_updated_at before update on public.concerts for each row execute function public.set_updated_at();
drop trigger if exists pieces_updated_at on public.pieces;
create trigger pieces_updated_at before update on public.pieces for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.ensembles enable row level security;
alter table public.ensemble_memberships enable row level security;
alter table public.concerts enable row level security;
alter table public.pieces enable row level security;
alter table public.activity_events enable row level security;

grant select, insert, update, delete on public.profiles, public.ensembles,
  public.ensemble_memberships, public.concerts, public.pieces, public.activity_events
  to authenticated;

drop policy if exists "profiles readable by shared ensemble members" on public.profiles;
create policy "profiles readable by shared ensemble members" on public.profiles for select using (
  id = auth.uid() or exists (
    select 1 from public.ensemble_memberships mine
    join public.ensemble_memberships theirs on theirs.ensemble_id = mine.ensemble_id
    where mine.user_id = auth.uid() and theirs.user_id = profiles.id
  )
);
drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own" on public.profiles for insert with check (id = auth.uid());
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "members can read ensembles" on public.ensembles;
create policy "members can read ensembles" on public.ensembles for select using (public.is_ensemble_member(id));
drop policy if exists "directors can create ensembles" on public.ensembles;
create policy "directors can create ensembles" on public.ensembles for insert with check (
  owner_id = auth.uid() and exists (select 1 from public.profiles where id = auth.uid() and role = 'director')
);
drop policy if exists "directors can update ensembles" on public.ensembles;
create policy "directors can update ensembles" on public.ensembles for update using (public.is_ensemble_director(id));
drop policy if exists "directors can delete ensembles" on public.ensembles;
create policy "directors can delete ensembles" on public.ensembles for delete using (public.is_ensemble_director(id));

drop policy if exists "members can read memberships" on public.ensemble_memberships;
create policy "members can read memberships" on public.ensemble_memberships for select using (public.is_ensemble_member(ensemble_id));
drop policy if exists "directors can add memberships" on public.ensemble_memberships;
create policy "directors can add memberships" on public.ensemble_memberships for insert with check (public.is_ensemble_director(ensemble_id));
drop policy if exists "directors can update memberships" on public.ensemble_memberships;
create policy "directors can update memberships" on public.ensemble_memberships for update using (public.is_ensemble_director(ensemble_id));
drop policy if exists "directors can delete memberships" on public.ensemble_memberships;
create policy "directors can delete memberships" on public.ensemble_memberships for delete using (public.is_ensemble_director(ensemble_id));

drop policy if exists "members can read concerts" on public.concerts;
create policy "members can read concerts" on public.concerts for select using (public.is_ensemble_member(ensemble_id));
drop policy if exists "directors can manage concerts" on public.concerts;
create policy "directors can manage concerts" on public.concerts for all using (public.is_ensemble_director(ensemble_id)) with check (public.is_ensemble_director(ensemble_id));

drop policy if exists "members can read pieces" on public.pieces;
create policy "members can read pieces" on public.pieces for select using (
  exists (select 1 from public.concerts where concerts.id = pieces.concert_id and public.is_ensemble_member(concerts.ensemble_id))
);
drop policy if exists "directors can manage pieces" on public.pieces;
create policy "directors can manage pieces" on public.pieces for all using (
  exists (select 1 from public.concerts where concerts.id = pieces.concert_id and public.is_ensemble_director(concerts.ensemble_id))
) with check (
  exists (select 1 from public.concerts where concerts.id = pieces.concert_id and public.is_ensemble_director(concerts.ensemble_id))
);

drop policy if exists "members can read activity" on public.activity_events;
create policy "members can read activity" on public.activity_events for select using (public.is_ensemble_member(ensemble_id));
drop policy if exists "directors can create activity" on public.activity_events;
create policy "directors can create activity" on public.activity_events for insert with check (public.is_ensemble_director(ensemble_id));
