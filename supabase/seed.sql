-- Repeatable ScoreSync demo seed. Create two accounts through the app first,
-- then run this file in the Supabase SQL editor after replacing both UUIDs.
-- No credentials are stored here.

create or replace function public.seed_scoresync_demo(director uuid, musician uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  demo_ensemble uuid;
  demo_concert uuid;
begin
  if not exists (select 1 from public.profiles where id = director and role = 'director') then
    raise exception 'director must reference an existing director profile';
  end if;
  if not exists (select 1 from public.profiles where id = musician) then
    raise exception 'musician must reference an existing profile';
  end if;

  delete from public.ensembles where name = 'ScoreSync Demo Ensemble' and owner_id = director;

  insert into public.ensembles (name, description, cover_color, owner_id)
  values ('ScoreSync Demo Ensemble', 'Repeatable development demo data.', '#6e3025', director)
  returning id into demo_ensemble;

  insert into public.ensemble_instruments (ensemble_id, name, is_default)
  values (demo_ensemble, 'Violin I', false);

  insert into public.ensemble_memberships (ensemble_id, user_id, role, grade, main_instrument)
  values (demo_ensemble, musician, 'musician', '10', 'Violin I');

  insert into public.concerts (ensemble_id, title, date, venue, description)
  values (demo_ensemble, 'Demo Concert', current_date + 30, 'ScoreSync Hall', 'A seeded concert folder.')
  returning id into demo_concert;

  insert into public.pieces (concert_id, title, composer, instrument, page_count)
  values (demo_concert, 'Demo Overture', 'ScoreSync Composer', 'Full Score', 0);

  insert into public.activity_events (ensemble_id, concert_id, actor_id, type, description)
  values (demo_ensemble, demo_concert, director, 'concert_created', 'Created Demo Concert');
end;
$$;

-- Example:
-- select public.seed_scoresync_demo('DIRECTOR_PROFILE_UUID', 'MUSICIAN_PROFILE_UUID');
