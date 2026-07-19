# Section-leader delegation rollout

## Supabase migration steps

1. Back up the production database and verify the existing official-part migration (`202607180011_official_part_library.sql`) has been applied.
2. Apply `supabase/migrations/202607180013_section_leader_delegation.sql` through the Supabase SQL editor or CLI:

   ```sh
   supabase db push
   ```

3. Confirm the migration creates `section_leader_assignment_tasks`, both RPCs, and its partial unique index.
4. Deploy the API and web application together. Regenerate client code first when deploying from source:

   ```sh
   pnpm --filter @workspace/api-spec run codegen
   pnpm run typecheck
   ```

5. Smoke-test with separate director, leader, and musician accounts before enabling delegation for a real concert.

## Test checklist

### Director

- Set a musician's main instrument and `section_leader` title in an ensemble.
- Add that leader and other same-instrument musicians as concert participants; create a piece and its official parts.
- Delegate the piece's instrument section from the piece library. Confirm that a second active task for the same piece/instrument is rejected.
- Confirm the director can still use the complete assignment roster, including cross-instrument overrides, and can change task leader, due date, status, revoke, or complete the task.
- Archive the concert and verify task creation/updates and leader assignment work are denied while existing PDFs retain their prior archive behavior.

### Section leader

- Confirm the normal **My assigned part** still shows only the leader's own assigned PDF.
- For a concert the leader participates in, confirm **Section library** lists only official parts whose instrument matches the leader's main instrument; verify no conductor score or another section is visible.
- Open the task dashboard. Confirm each task shows concert, piece, instrument, due date, and state.
- Open a task and confirm its roster contains only participating musicians with the delegated instrument. Assign, reassign, and unassign parts; confirm the task becomes `in progress`.
- Complete the task and confirm assignment controls no longer allow edits. Verify a leader cannot call the director roster, participant, upload, or unrelated task endpoints.

### Musician

- Confirm no task data or Section library is returned for a non-leader musician.
- Confirm **My assigned part** continues to return exactly that musician's assignment and no other official part.
- Confirm musician personal uploads, archive access, and existing conductor-score restrictions behave unchanged.

## Security verification queries

Use the Supabase policy simulator or separate JWT sessions to verify that a leader cannot select an official part from a different instrument, a conductor score, a task assigned to another leader, or a participant outside the task section. The two assignment RPCs are the only leader write path; do not grant leaders direct write policies on `official_part_assignments`.
