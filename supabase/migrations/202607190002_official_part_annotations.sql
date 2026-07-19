-- Annotation MVP: every record targets one current official-part identity and
-- the version that was open when the annotation was placed. Coordinates are
-- normalized to the rendered page, never translated between parts or versions.
create table public.official_part_annotations (
  id uuid primary key default gen_random_uuid(),
  piece_id uuid not null references public.pieces(id) on delete cascade,
  official_part_id uuid not null references public.official_piece_parts(id) on delete cascade,
  official_part_version integer not null check (official_part_version >= 1),
  page_number integer not null check (page_number >= 1),
  normalized_x double precision not null check (normalized_x >= 0 and normalized_x <= 1),
  normalized_y double precision not null check (normalized_y >= 0 and normalized_y <= 1),
  measure_number integer not null check (measure_number >= 0),
  annotation_type text not null check (annotation_type in ('text', 'symbol')),
  annotation_value text not null check (char_length(trim(annotation_value)) between 1 and 500),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  visibility text not null check (visibility in ('personal', 'shared')),
  author_id uuid not null references public.profiles(id) on delete restrict,
  author_role text not null check (author_role in ('director', 'section_leader', 'musician')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((visibility = 'personal' and author_role = 'musician') or visibility = 'shared')
);

create index official_part_annotations_piece_sort_idx
  on public.official_part_annotations(piece_id, measure_number, page_number, created_at);
create index official_part_annotations_part_version_idx
  on public.official_part_annotations(official_part_id, official_part_version, page_number);

create or replace function public.validate_official_part_annotation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE'
    and new.piece_id = old.piece_id
    and new.official_part_id = old.official_part_id
    and new.official_part_version = old.official_part_version
    and new.page_number = old.page_number then
    return new;
  end if;
  if not exists (
    select 1 from public.official_piece_parts op
    where op.id = new.official_part_id
      and op.piece_id = new.piece_id
      and op.version_number = new.official_part_version
      and (op.page_count is null or new.page_number <= op.page_count)
  ) then
    raise exception 'Annotation must target an existing official part and its current PDF version';
  end if;
  return new;
end;
$$;
create trigger official_part_annotations_validate
  before insert or update on public.official_part_annotations
  for each row execute function public.validate_official_part_annotation();

create or replace function public.annotation_author_role(target_part_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when public.can_manage_official_piece_sources(op.piece_id) then 'director'
    when public.is_active_section_leader_for_part(op.id) then 'section_leader'
    else 'musician'
  end
  from public.official_piece_parts op where op.id = target_part_id;
$$;

create or replace function public.can_create_personal_annotation(target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.official_part_assignments a
    join public.ensemble_memberships m on m.id = a.membership_id
    where a.official_part_id = target_part_id and m.user_id = auth.uid() and m.role = 'musician'
  );
$$;

create or replace function public.can_create_shared_annotation(target_part_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_manage_official_piece_sources(op.piece_id)
    or public.is_active_section_leader_for_part(op.id)
  from public.official_piece_parts op where op.id = target_part_id;
$$;

alter table public.official_part_annotations enable row level security;
grant select, insert, update, delete on public.official_part_annotations to authenticated;

create policy "annotation readers are scoped to exact official parts" on public.official_part_annotations
  for select to authenticated using (
    public.can_manage_official_piece_sources(piece_id)
    or author_id = auth.uid()
    or (visibility = 'shared' and public.can_read_official_part(official_part_id))
  );
create policy "musicians create personal assigned-part annotations" on public.official_part_annotations
  for insert to authenticated with check (
    author_id = auth.uid() and visibility = 'personal' and author_role = 'musician'
    and public.can_create_personal_annotation(official_part_id)
  );
create policy "directors and leaders create scoped shared annotations" on public.official_part_annotations
  for insert to authenticated with check (
    author_id = auth.uid() and visibility = 'shared'
    and author_role = public.annotation_author_role(official_part_id)
    and public.can_create_shared_annotation(official_part_id)
  );
create policy "authors update their annotations" on public.official_part_annotations
  for update to authenticated using (author_id = auth.uid()) with check (
    author_id = auth.uid()
    and ((visibility = 'personal' and author_role = 'musician' and public.can_create_personal_annotation(official_part_id))
      or (visibility = 'shared' and author_role = public.annotation_author_role(official_part_id) and public.can_create_shared_annotation(official_part_id)))
  );
create policy "authors delete their annotations" on public.official_part_annotations
  for delete to authenticated using (author_id = auth.uid());
create policy "directors manage shared ensemble annotations" on public.official_part_annotations
  for all to authenticated using (visibility = 'shared' and public.can_manage_official_piece_sources(piece_id))
  with check (visibility = 'shared' and public.can_manage_official_piece_sources(piece_id));
