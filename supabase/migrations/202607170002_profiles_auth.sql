-- Keep application profiles in sync with Supabase Auth users.

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  profile_name text;
  profile_role text;
begin
  profile_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'ScoreSync user'
  );
  profile_role := case
    when new.raw_user_meta_data ->> 'role' in ('director', 'musician')
      then new.raw_user_meta_data ->> 'role'
    else 'musician'
  end;

  insert into public.profiles (id, email, name, role, avatar_url)
  values (new.id, new.email, profile_name, profile_role, null)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

-- A signed-in user can read their own profile, and no one else's.
drop policy if exists "profiles readable by shared ensemble members" on public.profiles;
drop policy if exists "profiles read own" on public.profiles;
create policy "profiles read own" on public.profiles
  for select using (id = auth.uid());
