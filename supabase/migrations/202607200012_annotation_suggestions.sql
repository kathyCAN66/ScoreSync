-- Annotation suggestion MVP. A suggestion is the same canonical annotation
-- record while it awaits review; approval/disregard only changes its state.
alter table public.official_part_annotations
  add column if not exists approved_by uuid references public.profiles(id) on delete set null,
  add column if not exists approver_role text check (approver_role in ('director', 'section_leader')),
  add column if not exists approved_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewer_role text check (reviewer_role in ('director', 'section_leader')),
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_action text check (review_action in ('approved', 'disregarded'));

alter table public.official_part_annotations
  drop constraint if exists official_part_annotations_visibility_check;
alter table public.official_part_annotations
  add constraint official_part_annotations_visibility_check
  check (visibility in ('personal', 'shared', 'suggested'));

create index if not exists official_part_annotations_pending_part_idx
  on public.official_part_annotations(official_part_id, measure_number, page_number, created_at)
  where visibility = 'suggested';

create or replace function public.can_review_annotation_suggestion(target_annotation_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.official_part_annotations a
    where a.id = target_annotation_id
      and a.visibility = 'suggested'
      and a.target_kind = 'official_part'
      and (
        public.can_manage_official_piece_sources(a.piece_id)
        or public.is_active_section_leader_for_part(a.official_part_id)
      )
  );
$$;

create or replace function public.can_manage_shared_annotation(target_annotation_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.official_part_annotations a
    where a.id = target_annotation_id
      and a.visibility = 'shared'
      and a.target_kind = 'official_part'
      and (
        public.can_manage_official_piece_sources(a.piece_id)
        or public.is_active_section_leader_for_part(a.official_part_id)
      )
  );
$$;

create or replace function public.validate_annotation_suggestion_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.visibility = 'suggested' then
    if new.visibility not in ('shared', 'personal')
      or new.piece_id is distinct from old.piece_id
      or new.target_kind is distinct from old.target_kind
      or new.official_part_id is distinct from old.official_part_id
      or new.official_part_version is distinct from old.official_part_version
      or new.page_number is distinct from old.page_number
      or new.normalized_x is distinct from old.normalized_x
      or new.normalized_y is distinct from old.normalized_y
      or new.measure_number is distinct from old.measure_number
      or new.annotation_type is distinct from old.annotation_type
      or new.annotation_value is distinct from old.annotation_value
      or new.author_id is distinct from old.author_id
      or new.author_role is distinct from old.author_role
      or new.reviewed_by is null
      or new.reviewer_role is null
      or new.reviewed_at is null
    then raise exception 'Pending suggestions may only be reviewed in place'; end if;
    if new.visibility = 'shared' and (new.review_action <> 'approved' or new.approved_by is null or new.approver_role is null or new.approved_at is null) then
      raise exception 'Approved suggestions require approval metadata';
    end if;
    if new.visibility = 'personal' and (new.review_action <> 'disregarded' or new.approved_by is not null or new.approver_role is not null or new.approved_at is not null) then
      raise exception 'Disregarded suggestions cannot retain approval metadata';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists official_part_annotations_validate_suggestion_review on public.official_part_annotations;
create trigger official_part_annotations_validate_suggestion_review
  before update on public.official_part_annotations
  for each row execute function public.validate_annotation_suggestion_review();

-- RLS is the authority boundary: only the author and the exact part's
-- director/section leader can read a pending suggestion.
drop policy if exists "annotation readers retain exact target and dissemination scope" on public.official_part_annotations;
create policy "annotation readers retain exact target and dissemination scope" on public.official_part_annotations
  for select to authenticated using (
    author_id = auth.uid()
    or (visibility = 'suggested' and public.can_review_annotation_suggestion(id))
    or (visibility <> 'suggested' and (
      public.can_manage_official_piece_sources(piece_id)
      or (target_kind = 'official_part' and visibility = 'shared' and public.can_read_official_part(official_part_id))
      or (visibility = 'shared' and exists (
        select 1 from public.official_part_annotation_targets t
        where t.annotation_id = official_part_annotations.id
          and public.can_read_annotation_target(t.annotation_id, t.target_part_id)
      ))
    ))
  );

drop policy if exists "authors create allowed personal annotations" on public.official_part_annotations;
create policy "authors create allowed personal annotations" on public.official_part_annotations
  for insert to authenticated with check (
    author_id = auth.uid() and (
      (visibility = 'suggested' and target_kind = 'official_part' and author_role = 'musician'
        and public.can_create_personal_annotation(official_part_id))
      or (visibility = 'personal' and (
        (target_kind = 'conductor_score' and author_role = 'director' and public.can_manage_official_piece_sources(piece_id))
        or (target_kind = 'official_part' and ((author_role = 'musician' and public.can_create_personal_annotation(official_part_id)) or (author_role = 'section_leader' and public.is_active_section_leader_for_part(official_part_id)) or (author_role = 'director' and public.can_manage_official_piece_sources(piece_id))))
      )
    )
  ));

drop policy if exists "authors update allowed annotations" on public.official_part_annotations;
create policy "authors update allowed annotations" on public.official_part_annotations
  for update to authenticated using (author_id = auth.uid()) with check (
    author_id = auth.uid() and (
      (visibility = 'suggested' and target_kind = 'official_part' and author_role = 'musician' and public.can_create_personal_annotation(official_part_id))
      or (visibility = 'personal' and (
        (target_kind = 'conductor_score' and author_role = 'director' and public.can_manage_official_piece_sources(piece_id))
        or (target_kind = 'official_part' and ((author_role = 'musician' and public.can_create_personal_annotation(official_part_id)) or (author_role = 'section_leader' and public.is_active_section_leader_for_part(official_part_id)) or (author_role = 'director' and public.can_manage_official_piece_sources(piece_id))))
      )
      or (visibility = 'shared' and author_role = public.annotation_author_role(official_part_id) and public.can_create_shared_annotation(official_part_id))
    )
  ));

drop policy if exists "reviewers transition pending suggestions" on public.official_part_annotations;
create policy "reviewers transition pending suggestions" on public.official_part_annotations
  for update to authenticated using (public.can_review_annotation_suggestion(id))
  with check (
    visibility in ('shared', 'personal')
    and reviewed_by = auth.uid()
    and reviewer_role in ('director', 'section_leader')
    and (
      (reviewer_role = 'director' and public.can_manage_official_piece_sources(piece_id))
      or (reviewer_role = 'section_leader' and public.is_active_section_leader_for_part(official_part_id))
    )
  );

drop policy if exists "reviewers manage approved shared annotations" on public.official_part_annotations;
create policy "reviewers manage approved shared annotations" on public.official_part_annotations
  for update to authenticated using (public.can_manage_shared_annotation(id))
  with check (visibility = 'shared' and target_kind = 'official_part' and (
    public.can_manage_official_piece_sources(piece_id)
    or public.is_active_section_leader_for_part(official_part_id)
  ));

drop policy if exists "authors delete their annotations" on public.official_part_annotations;
drop policy if exists "authors delete their editable annotations" on public.official_part_annotations;
create policy "authors delete their editable annotations" on public.official_part_annotations
  for delete to authenticated using (
    author_id = auth.uid() and visibility in ('personal', 'suggested')
  );
drop policy if exists "reviewers delete approved shared annotations" on public.official_part_annotations;
create policy "reviewers delete approved shared annotations" on public.official_part_annotations
  for delete to authenticated using (public.can_manage_shared_annotation(id));
