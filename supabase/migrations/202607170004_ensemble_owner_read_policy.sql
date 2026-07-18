-- Let an ensemble owner read the row during INSERT ... RETURNING, before the
-- after-insert trigger creates their owner membership.

drop policy if exists "members can read ensembles" on public.ensembles;
create policy "members can read ensembles" on public.ensembles
  for select using (
    owner_id = auth.uid() or public.is_ensemble_member(id)
  );
