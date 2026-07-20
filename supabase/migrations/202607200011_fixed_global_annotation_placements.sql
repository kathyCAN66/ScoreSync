-- Final placement MVP: cross-PDF shares get one global marker, set once.
-- Recipient/private placement records were introduced only by the unfinished
-- placement branch and are intentionally retired rather than surfaced.
drop table if exists public.official_part_annotation_placements;

-- A unique primary key already protects the first global placement. Remove the
-- later correction path at both privilege and RLS levels so no marker moves.
drop policy if exists "authorized users update global annotation placements"
  on public.official_part_annotation_global_placements;
revoke update on public.official_part_annotation_global_placements from authenticated;
