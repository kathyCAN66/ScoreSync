-- Recover application profiles for Auth users created before the profile trigger.
-- Safe to rerun: existing profiles are left unchanged.

insert into public.profiles (id, email, name, role, avatar_url)
select
  auth_user.id,
  coalesce(auth_user.email, ''),
  coalesce(
    nullif(trim(auth_user.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(auth_user.email, ''), '@', 1), ''),
    'ScoreSync user'
  ),
  case
    when auth_user.raw_user_meta_data ->> 'role' in ('director', 'musician')
      then auth_user.raw_user_meta_data ->> 'role'
    else 'musician'
  end,
  null
from auth.users as auth_user
on conflict (id) do nothing;
