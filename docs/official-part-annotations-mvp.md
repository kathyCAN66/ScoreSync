# Official-part annotations MVP

Migration: `supabase/migrations/202607190002_official_part_annotations.sql`

## Setup

1. Apply the migration with the project's normal Supabase migration workflow.
2. Install workspace dependencies with `pnpm install` (the client now uses `pdfjs-dist` to render signed private PDFs).
3. Regenerate API clients after API-spec changes with `pnpm --filter @workspace/api-spec run codegen`.
4. Run `pnpm typecheck` and start the API and ScoreSync client as usual.

Annotations target `official_part_id` plus the exact `official_part_version`. The viewer draws markers only when both match the PDF it rendered. Annotations for another version remain in that part's sidebar with an “Other PDF version” label.

## Dissemination and visibility

An annotation has one current visibility state: **Personal** or **Shared**. Publishing changes the same annotation to Shared; taking it back changes that same annotation to Personal. It is never represented by a personal source plus a shared copy.

Cross-PDF target shares are sidebar-only and keep no target-PDF coordinates. Target records are retained when an author makes a note Personal, but are dormant and inaccessible to recipients. Republishing the same authored note intentionally reactivates those previously authorized targets; authors can review or remove them from the edit panel before or after republishing.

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

## Author-only mutations and tag inspector checklist

### Director

- Enable the existing student-personal filter, then click a student tag in View and Annotate modes. Confirm the enlarged inspector opens, but no edit/delete/publish/unpublish action is available.
- Confirm the API returns `403` if a director attempts to update or delete another author’s annotation directly.
- Confirm the director’s own private tags use the configured light color and the director’s own shared tags use its darker paired color; another director’s shared tags use the consistent director color.

### Section leader

- Click another author’s tag in either mode and confirm it opens the read-only inspector. Click the leader’s own tag in Annotate mode and confirm it opens editing.
- Confirm director-shared and section-leader-shared tags use distinct colors, while personal color remains a dedicated preference.

### Musician

- In View mode, click text and symbol tags and confirm the inspector shows complete text or an enlarged symbol.
- In Annotate mode, confirm only the musician’s own tags enter editing; all other visible tags remain read-only.

### Director

- Confirm **View** mode allows normal reading and scrolling. Switch to **Annotate** mode: a deliberate click on blank score opens the note form, while a drag/scroll does not; clicking your existing marker opens editing.
- In the sidebar, independently toggle personal, director/leader shared, and (for directors) other users' personal notes; confirm markers and list entries change together without exposing records absent from the API response.
- Use **Manage visibility** to publish selected personal notes, then unpublish a published copy after confirmation. Confirm the original personal note remains.
- On an official part, confirm the default filter is **Shared notes**; switch to **All relevant** and confirm visible student personal notes are reviewable but not editable.
- Switch between **Personal mode** and **Shared to part** before adding a note. Confirm new shared notes use the director color and are scoped to that exact part/version.
- Select one or more of the director's personal part notes and publish them. Confirm shared copies retain the author, show the published-copy lineage, and leave originals intact.
- Open the conductor score and confirm only **Personal mode** is available. Add a note, refresh, and confirm it renders only on that exact conductor PDF/version and never appears on an instrument part.

### Section leader

- Toggle View/Annotate and use the Personal / Shared-to-section creation setting. Verify marker clicks edit only the leader's own notes.
- In **Manage visibility**, publish and unpublish only the leader's own notes; confirm no other author's notes are selectable.
- On a permitted section part, switch between **Personal mode** and **Shared to section**. Confirm shared notes use the section-leader color.
- Toggle **My notes** and **Section shared**. Confirm only the active section's server-authorized records are visible.
- Publish a personal official-part note and confirm a shared copy is created without changing the original. Confirm conductor score access and publishing are unavailable.

### Musician

- Confirm Annotate mode exposes only Personal creation, and sidebar visibility toggles include only My personal, Director shared, and Section-leader shared notes.
- Confirm the annotation preferences dialog changes the color used by the next personal annotation, without a per-note creation color picker.
- On the assigned part, confirm **Personal mode** is the only creation mode and **My notes** / **Shared notes** filter only records returned by RLS.
- Change the personal default color, create another note, and confirm the saved preference is used.
- Confirm publication controls, section shared mode, conductor-score annotations, and another part's annotations are unavailable.
