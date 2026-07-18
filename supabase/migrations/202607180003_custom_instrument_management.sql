-- Custom instruments may be renamed without breaking roster memberships. The
-- default catalog remains immutable through the client RLS policies.

alter table public.ensemble_memberships
  drop constraint if exists ensemble_memberships_main_instrument_fkey,
  add constraint ensemble_memberships_main_instrument_fkey
    foreign key (ensemble_id, main_instrument)
    references public.ensemble_instruments (ensemble_id, name)
    on update cascade;

drop policy if exists "directors can manage ensemble instruments" on public.ensemble_instruments;
drop policy if exists "directors can add custom ensemble instruments" on public.ensemble_instruments;
drop policy if exists "directors can update custom ensemble instruments" on public.ensemble_instruments;
drop policy if exists "directors can delete custom ensemble instruments" on public.ensemble_instruments;

create policy "directors can add custom ensemble instruments" on public.ensemble_instruments
  for insert with check (
    public.is_ensemble_director(ensemble_id) and is_default = false
  );
create policy "directors can update custom ensemble instruments" on public.ensemble_instruments
  for update using (
    public.is_ensemble_director(ensemble_id) and is_default = false
  ) with check (
    public.is_ensemble_director(ensemble_id) and is_default = false
  );
create policy "directors can delete custom ensemble instruments" on public.ensemble_instruments
  for delete using (
    public.is_ensemble_director(ensemble_id) and is_default = false
  );
