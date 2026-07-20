-- Annotation content and author-management remain exclusively author-owned.
-- Reviewers may only transition a pending suggestion through the dedicated
-- review policy; target-part viewers retain only first-placement access.
drop policy if exists "reviewers manage approved shared annotations" on public.official_part_annotations;
drop policy if exists "reviewers delete approved shared annotations" on public.official_part_annotations;
drop policy if exists "authors delete their editable annotations" on public.official_part_annotations;
drop policy if exists "authors delete their annotations" on public.official_part_annotations;
create policy "authors delete their own annotations" on public.official_part_annotations
  for delete to authenticated using (
    author_id = auth.uid()
    and approved_by is null
  );
