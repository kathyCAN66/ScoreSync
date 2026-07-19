-- Directors retain their existing read scope, but mutation authority is always
-- owned by the annotation author. The author policies created by the MVP remain
-- in place; this removes the former director-wide shared-note override.
drop policy if exists "directors manage shared ensemble annotations" on public.official_part_annotations;
