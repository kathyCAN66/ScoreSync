-- Annotation targets now include the director's private conductor score. Existing
-- records remain official-part annotations and retain their current visibility.
alter table public.official_part_annotations
  add column if not exists target_kind text not null default 'official_part'
    check (target_kind in ('official_part', 'conductor_score')),
  add column if not exists published_from_annotation_id uuid references public.official_part_annotations(id) on delete set null,
  add column if not exists published_from_created_at timestamptz;

alter table public.official_part_annotations
  alter column official_part_id drop not null;

-- The MVP's original table check allowed personal notes only for musicians.
-- Target-aware RLS below now governs director and leader personal notes.
alter table public.official_part_annotations
  drop constraint if exists official_part_annotations_check;

alter table public.official_part_annotations
  add constraint official_part_annotations_target_shape check (
    (target_kind = 'official_part' and official_part_id is not null)
    or (target_kind = 'conductor_score' and official_part_id is null)
  );

create index if not exists official_part_annotations_target_version_idx
  on public.official_part_annotations(piece_id, target_kind, official_part_id, official_part_version, page_number);

create table if not exists public.annotation_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  personal_color text not null default '#2563eb' check (personal_color ~ '^#[0-9A-Fa-f]{6}$'),
  updated_at timestamptz not null default now()
);
alter table public.annotation_preferences enable row level security;
grant select, insert, update on public.annotation_preferences to authenticated;
create policy "users manage their annotation preferences" on public.annotation_preferences
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.validate_official_part_annotation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE'
    and new.piece_id = old.piece_id
    and new.target_kind = old.target_kind
    and new.official_part_id is not distinct from old.official_part_id
    and new.official_part_version = old.official_part_version
    and new.page_number = old.page_number then
    return new;
  end if;
  if new.target_kind = 'official_part' and exists (
    select 1 from public.official_piece_parts op
    where op.id = new.official_part_id and op.piece_id = new.piece_id
      and op.version_number = new.official_part_version
      and (op.page_count is null or new.page_number <= op.page_count)
  ) then return new; end if;
  if new.target_kind = 'conductor_score' and exists (
    select 1 from public.official_conductor_scores cs
    where cs.piece_id = new.piece_id and cs.version_number = new.official_part_version
      and (cs.page_count is null or new.page_number <= cs.page_count)
  ) then return new; end if;
  raise exception 'Annotation must target an existing current official PDF version';
end;
$$;

-- Replace the original part-only policies with target-aware policies. The
-- underlying part visibility checks remain the source of truth for students.
drop policy if exists "annotation readers are scoped to exact official parts" on public.official_part_annotations;
drop policy if exists "musicians create personal assigned-part annotations" on public.official_part_annotations;
drop policy if exists "directors and leaders create scoped shared annotations" on public.official_part_annotations;
drop policy if exists "authors update their annotations" on public.official_part_annotations;
drop policy if exists "authors delete their annotations" on public.official_part_annotations;
drop policy if exists "directors manage shared ensemble annotations" on public.official_part_annotations;

create policy "annotation readers retain exact target scope" on public.official_part_annotations
  for select to authenticated using (
    public.can_manage_official_piece_sources(piece_id)
    or author_id = auth.uid()
    or (target_kind = 'official_part' and visibility = 'shared' and public.can_read_official_part(official_part_id))
  );
create policy "authors create allowed personal annotations" on public.official_part_annotations
  for insert to authenticated with check (
    author_id = auth.uid() and visibility = 'personal' and (
      (target_kind = 'conductor_score' and author_role = 'director' and public.can_manage_official_piece_sources(piece_id))
      or (target_kind = 'official_part' and (
        (author_role = 'musician' and public.can_create_personal_annotation(official_part_id))
        or (author_role = 'section_leader' and public.is_active_section_leader_for_part(official_part_id))
        or (author_role = 'director' and public.can_manage_official_piece_sources(piece_id))
      ))
    )
  );
create policy "directors and leaders create scoped shared annotations" on public.official_part_annotations
  for insert to authenticated with check (
    target_kind = 'official_part' and author_id = auth.uid() and visibility = 'shared'
    and author_role = public.annotation_author_role(official_part_id)
    and public.can_create_shared_annotation(official_part_id)
  );
create policy "authors update allowed annotations" on public.official_part_annotations
  for update to authenticated using (author_id = auth.uid()) with check (
    author_id = auth.uid() and (
      (visibility = 'personal' and (
        (target_kind = 'conductor_score' and author_role = 'director' and public.can_manage_official_piece_sources(piece_id))
        or (target_kind = 'official_part' and ((author_role = 'musician' and public.can_create_personal_annotation(official_part_id)) or (author_role = 'section_leader' and public.is_active_section_leader_for_part(official_part_id)) or (author_role = 'director' and public.can_manage_official_piece_sources(piece_id))))
      ))
      or (target_kind = 'official_part' and visibility = 'shared' and author_role = public.annotation_author_role(official_part_id) and public.can_create_shared_annotation(official_part_id))
    )
  );
create policy "authors delete their annotations" on public.official_part_annotations
  for delete to authenticated using (author_id = auth.uid());
create policy "directors manage shared ensemble annotations" on public.official_part_annotations
  for all to authenticated using (target_kind = 'official_part' and visibility = 'shared' and public.can_manage_official_piece_sources(piece_id))
  with check (target_kind = 'official_part' and visibility = 'shared' and public.can_manage_official_piece_sources(piece_id));
