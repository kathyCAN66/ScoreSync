# Official-part annotations MVP

Migration: `supabase/migrations/202607190002_official_part_annotations.sql`

## Setup

1. Apply the migration with the project's normal Supabase migration workflow.
2. Install workspace dependencies with `pnpm install` (the client now uses `pdfjs-dist` to render signed private PDFs).
3. Regenerate API clients after API-spec changes with `pnpm --filter @workspace/api-spec run codegen`.
4. Run `pnpm typecheck` and start the API and ScoreSync client as usual.

Annotations target `official_part_id` plus the exact `official_part_version`. The viewer draws markers only when both match the PDF it rendered. Annotations for another version remain in that part's sidebar with an “Other PDF version” label.

## Acceptance checklist

### Director

- Open the official Clarinet 3 part from the director library; the conductor score is not used as an annotation target.
- Add a shared text annotation and a shared curated-symbol annotation on a page, with a measure number and color.
- Refresh the viewer: markers remain at the same relative locations and sidebar entries show director, color, role, and Shared.
- Replace the official PDF. Existing annotations remain listed but do not overlay the replacement PDF.
- Verify another director can view all ensemble annotations and can edit/delete shared annotations.

### Section leader

- As an active leader, open an official part from the leader's own instrument section and add a Shared annotation.
- Confirm it is visible to a musician assigned to that exact part.
- Attempt a different section's part and confirm it is neither listed nor annotatable.
- Confirm a leader cannot make a Personal annotation unless they are assigned that exact part as a musician.

### Musician

- Confirm only the assigned official part is visible (no conductor score, other official parts, or unrelated shared annotations).
- Add, edit, and delete a Personal annotation on that assigned part.
- Confirm Personal annotations are not visible to other musicians; Shared annotations for the exact assigned part are visible.
- Attempt to create Shared or annotate an unassigned part and confirm the API denies it.

## Modes, filters, publishing, and conductor-score checklist

### Director

- On an official part, confirm the default filter is **Shared notes**; switch to **All relevant** and confirm visible student personal notes are reviewable but not editable.
- Switch between **Personal mode** and **Shared to part** before adding a note. Confirm new shared notes use the director color and are scoped to that exact part/version.
- Select one or more of the director's personal part notes and publish them. Confirm shared copies retain the author, show the published-copy lineage, and leave originals intact.
- Open the conductor score and confirm only **Personal mode** is available. Add a note, refresh, and confirm it renders only on that exact conductor PDF/version and never appears on an instrument part.

### Section leader

- On a permitted section part, switch between **Personal mode** and **Shared to section**. Confirm shared notes use the section-leader color.
- Toggle **My notes** and **Section shared**. Confirm only the active section's server-authorized records are visible.
- Publish a personal official-part note and confirm a shared copy is created without changing the original. Confirm conductor score access and publishing are unavailable.

### Musician

- On the assigned part, confirm **Personal mode** is the only creation mode and **My notes** / **Shared notes** filter only records returned by RLS.
- Change the personal default color, create another note, and confirm the saved preference is used.
- Confirm publication controls, section shared mode, conductor-score annotations, and another part's annotations are unavailable.
