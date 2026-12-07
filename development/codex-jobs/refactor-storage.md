# R3a refactor-storage (Wave 3)

From `development/refactor-master-plan-2026-12-06.md`, Wave 3: one `transaction(db, fn)` helper (audit 1.15), and `@jini-ai/db` migrate on 3 stores (audit 1.14), with the rest ratcheted.

Rules: AGENTS.md plus `development/codex-jobs/wave2-cloud-overrides.md` (template, one registry, R1d reporter, gates, ratchets down only, push rules). Never edit Jini; use only what the pinned `@jini-ai/*` version exports. If it lacks something, write the gap to `development/jini-requests-storage-2026-12-06.md`.

1. Add one `transaction(db, fn)` helper in the shared storage layer, and move every hand-rolled BEGIN/COMMIT/ROLLBACK to it.
2. Move 3 stores to `@jini-ai/db` migrate, choosing the simplest ones. Existing user data must open unchanged, so test the migration against a copy of a fixture database, never the owner's userData.
3. Add a guard (ratcheted) that counts the stores not yet on Jini migrate and the raw transactions, so the count only goes down.
4. Run alongside R3b and the FFmpeg removal: stay in storage files, append-only edits to shared files.
5. Write `development/refactor-storage-report-2026-12-06.md` with the stores moved, ratchet counts, gate results, and owner checks: open the app on existing data; ask the chat to create, edit and delete a task and a note.
