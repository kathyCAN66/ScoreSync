-- Re-run the safe legacy conversion for installations that received old
-- published-copy records before the in-place visibility transition shipped.
-- Only an explicitly linked personal predecessor is removed.
delete from public.official_part_annotations personal
using public.official_part_annotations shared
where shared.published_from_annotation_id = personal.id
  and personal.visibility = 'personal'
  and shared.visibility = 'shared';

update public.official_part_annotations
set published_from_annotation_id = null,
    published_from_created_at = null
where published_from_annotation_id is not null
   or published_from_created_at is not null;

-- Dissemination belongs only to a currently Shared annotation. Existing stale
-- target rows are removed, and every Shared -> Personal transition cleans them
-- up atomically. Re-sharing requires intentionally selecting targets again.
delete from public.official_part_annotation_targets target
using public.official_part_annotations annotation
where annotation.id = target.annotation_id
  and annotation.visibility <> 'shared';

create or replace function public.clear_annotation_targets_when_personal()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.visibility = 'shared' and new.visibility = 'personal' then
    delete from public.official_part_annotation_targets
    where annotation_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists official_part_annotations_clear_targets_when_personal on public.official_part_annotations;
create trigger official_part_annotations_clear_targets_when_personal
  after update of visibility on public.official_part_annotations
  for each row execute function public.clear_annotation_targets_when_personal();
