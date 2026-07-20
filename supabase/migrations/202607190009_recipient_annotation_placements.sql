-- A cross-part share remains one authoritative annotation. A recipient can add
-- a private marker to their own PDF without changing that source annotation.
create table if not exists public.official_part_annotation_placements (
  annotation_id uuid not null references public.official_part_annotations(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  target_part_id uuid not null references public.official_piece_parts(id) on delete cascade,
  target_part_version integer not null check (target_part_version >= 1),
  page_number integer not null check (page_number >= 1),
  normalized_x double precision not null check (normalized_x >= 0 and normalized_x <= 1),
  normalized_y double precision not null check (normalized_y >= 0 and normalized_y <= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (annotation_id, recipient_id, target_part_id, target_part_version)
);

create index if not exists official_part_annotation_placements_recipient_idx
  on public.official_part_annotation_placements(recipient_id, target_part_id, target_part_version);

-- This is deliberately scoped to a target dissemination row and the target's
-- *current* PDF version. Replacing an official PDF therefore makes old rows
-- ineligible instead of rendering them on the new document.
create or replace function public.can_manage_annotation_placement(
  placement_annotation_id uuid,
  placement_recipient_id uuid,
  placement_target_part_id uuid,
  placement_target_part_version integer
)
returns boolean language sql stable security definer set search_path = public as $$
  select placement_recipient_id = auth.uid()
    and exists (
      select 1
      from public.official_part_annotation_targets target
      join public.official_part_annotations annotation on annotation.id = target.annotation_id
      join public.official_piece_parts target_part on target_part.id = target.target_part_id
      where target.annotation_id = placement_annotation_id
        and target.target_part_id = placement_target_part_id
        and annotation.target_kind = 'official_part'
        and annotation.visibility = 'shared'
        and annotation.official_part_id <> placement_target_part_id
        and target_part.version_number = placement_target_part_version
        and public.can_read_official_part(target_part.id)
    );
$$;

create or replace function public.validate_official_part_annotation_placement()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_annotation_placement(
    new.annotation_id, new.recipient_id, new.target_part_id, new.target_part_version
  ) then
    raise exception 'Recipient placement must belong to an accessible shared target part and its current PDF version';
  end if;
  if not exists (
    select 1 from public.official_piece_parts target_part
    where target_part.id = new.target_part_id
      and (target_part.page_count is null or new.page_number <= target_part.page_count)
  ) then
    raise exception 'Recipient placement page must exist on the target PDF';
  end if;
  return new;
end;
$$;

drop trigger if exists official_part_annotation_placements_validate on public.official_part_annotation_placements;
create trigger official_part_annotation_placements_validate
  before insert or update on public.official_part_annotation_placements
  for each row execute function public.validate_official_part_annotation_placement();

alter table public.official_part_annotation_placements enable row level security;
grant select, insert, update, delete on public.official_part_annotation_placements to authenticated;

drop policy if exists "recipients manage only their private annotation placements" on public.official_part_annotation_placements;
create policy "recipients manage only their private annotation placements"
  on public.official_part_annotation_placements for all to authenticated
  using (
    recipient_id = auth.uid()
    and public.can_manage_annotation_placement(annotation_id, recipient_id, target_part_id, target_part_version)
  )
  with check (
    recipient_id = auth.uid()
    and public.can_manage_annotation_placement(annotation_id, recipient_id, target_part_id, target_part_version)
  );
