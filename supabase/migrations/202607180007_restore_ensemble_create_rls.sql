-- Restore director ensemble creation after the archive SELECT policy replaced
-- the owner-visible INSERT ... RETURNING safeguard.
-- The current ensembles schema names the director ownership column owner_id.

drop policy if exists "directors can create ensembles" on public.ensembles;
create policy "directors can create ensembles" on public.ensembles
  for insert
  with check (
    owner_id = auth.uid()
    and exists (
      select 1
      from public.profiles
      where id = auth.uid() and role = 'director'
    )
  );

drop policy if exists "members can read active ensembles and directors can read archived" on public.ensembles;
create policy "members can read active ensembles and directors can read archived" on public.ensembles
  for select using (
    owner_id = auth.uid()
    or (
      public.is_ensemble_member(id)
      and (archived_at is null or public.is_ensemble_director(id))
    )
  );
