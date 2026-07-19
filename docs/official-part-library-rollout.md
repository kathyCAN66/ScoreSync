# Official part library rollout

## Supabase migration steps

1. Confirm that the existing `piece-pdfs` bucket is **private**. Do not create a new bucket and do not change it to public.
2. From the repository root, link the intended project if needed:

   ```sh
   supabase link --project-ref <project-ref>
   ```

3. Apply all local migrations in chronological order, including `202607180011_official_part_library.sql` and `202607180012_fix_official_source_storage_rls.sql`:

   ```sh
   supabase db push
   ```

   For a hosted project without the CLI, in **Supabase Dashboard → SQL Editor → New query**, paste and run `supabase/migrations/202607180011_official_part_library.sql` first. Then open a second new query, paste and run `supabase/migrations/202607180012_fix_official_source_storage_rls.sql`. Run each once, in that order, after all earlier migrations are present.

4. Verify the three new tables exist with RLS enabled: `official_conductor_scores`, `official_piece_parts`, and `official_part_assignments`.
5. Verify Storage policies named `official score and part uploads are authorized`, `official score and part reads follow assignments`, and `directors delete official score and part sources` exist on `storage.objects`.
6. Deploy the API and web application built from this revision. The generated API clients are already refreshed from `lib/api-spec/openapi.yaml`.

The migration does not alter `piece_files` or delete storage objects. Existing conductor-score and personal-upload rows remain available through their current paths.

## Director checklist

- Upload a conductor score, select it in the official library, and confirm it opens in the embedded piece-page viewer without a new tab.
- Switch between the conductor score, multiple official parts, and the assignment roster; all should remain in the same piece page.
- Click **Refresh viewer** after allowing a signed link to expire; confirm the embedded viewer receives a new private URL.
- Replace a conductor score; refresh and confirm the displayed source has the higher version number and the new PDF.
- Add official parts such as `Clarinet / B-flat / Part 1`, `Violin / Part 2`, and `Percussion / Timpani`.
- Edit a part label and replace its PDF; verify assignments still point to it and an assigned musician receives the new version after refresh.
- Open the assignment roster. It should list only concert participants with musician role, their ensemble instrument, and either an official part or **Unassigned**.
- For a participant whose ensemble instrument matches an official part, confirm matching parts appear in the first selector group. Assign an item from the override group and confirm the deliberate mismatch saves immediately.
- Try assigning a non-participant through the API. The database trigger must reject it.
- Remove an assignment and delete an official part; confirm a deleted part is no longer assigned.
- Use **Delete permanently** for a conductor score and confirm its source disappears from the official library and cannot be opened with its old private URL after refresh. The piece, concert, ensemble, personal uploads, and other official parts must remain.
- Use **Delete permanently** for an assigned official part. Confirm the dialog names the part and reports the assigned-musician count; after confirming, confirm its private object and metadata are gone, the assignment roster is refreshed to **Unassigned**, and the remaining official parts stay intact.
- Attempt both delete endpoints as a musician and as a section leader, and as a director in another ensemble. Each request must be rejected; only a director in the owning ensemble can permanently delete the source.

## Musician checklist

- As a concert participant with an assignment, open the piece and confirm **My assigned part** is embedded in the current piece page and is the only official source returned.
- Refresh after the director replaces that official PDF; confirm the new version is displayed without leaving the page.
- Confirm **Refresh viewer** renews an expired signed link in place.
- Confirm the conductor score, other official parts, and the director assignment roster return no data/authorization when requested directly.
- Upload a personal PDF and confirm it remains visible as a personal upload, separate from **My assigned part**.
- Have a director permanently delete the musician's assigned official part. Refresh the piece: **My assigned part** must disappear immediately, while the musician's personal PDF remains available.
- As an ensemble musician who is not a concert participant, confirm the piece and its official sources are not accessible.
