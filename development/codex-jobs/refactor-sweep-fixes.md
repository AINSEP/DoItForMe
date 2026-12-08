# Job: fix the bug-sweep findings on codex/refactor

A read-only review of `bc7baabc..4c94a688` produced the six findings files in
`development/codex-jobs/sweep-2026-12-07/`. Read each one in full. Every finding there
has a file:line, a failure scenario and a suggested fix. Verify each one before fixing it.
If one turns out not to be real, say so in the report and leave the code alone.

Rules: AGENTS.md plus `development/codex-jobs/wave2-cloud-overrides.md`. Never edit Jini
(`@jini-ai/*`); if a fix needs Jini, write the request in the report. Ratchet down only.
Gates: `pnpm run gates` and `pnpm run guards:fixtures` with `DIFM_GUARD_BASE=bc7baabc`.
Do not run test suites.

## Fix (verified findings)

1. **High: Library readers in the main process** (`shell-jini.md`, 430cc369). PDF, DOCX
   and XLSX excerpt reads must run off the main process again, with the memory cap and the
   ~12 s timeout the old Word worker had. Bound the concurrency during file search.
2. **Medium: library.get and library.text fail outright when the reader refuses a file**
   (`shell-jini.md`). Return the item's metadata with no excerpt plus a clear reason, the
   way the old path did. This covers encrypted PDFs, wide XLSX files, a MIME mismatch and a
   sensitive name. The AI must still see the item's name, size and tags.
3. **Medium: the notification outbox worker is never restarted** (`tasks-messaging.md`,
   `storage.md`, f0e7550d). Restart it with backoff after an error or exit, and don't let
   one crash reject every later outbox call. Also check the packaged-build path: loading the
   worker from app.asar.
4. **Medium: lost deliveries after a downgrade and re-upgrade** (`storage.md`, f0e7550d).
   Make migration 0004 safe if the old outbox table reappears, for example by copying any
   new legacy rows idempotently before dropping the table.
5. **Low: one orphan legacy row blocks startup** (`storage.md`). Skip or quarantine orphan
   rows in 0004 rather than failing every launch.
6. **Medium: navigation.open reports failure after the page has opened**
   (`chat-nav.md`, e97573fe). When the route was opened but confirmation is late or
   mismatched, return success with a warning, not a throw.
7. **Low: opening by item alone assumes the page's first entity type** (`chat-nav.md`).
   Try every entity type the page has, or return the valid types in the error.
8. **Low: a PDF over 10 pages gives an action-items message the user can't act on**
   (`shell-jini.md`). Make the message say what the user or the AI can do, or process the
   first pages.
9. **Low: files named like `credentials.pdf` are unreadable** (`shell-jini.md`). If the
   block comes from Jini's deny list, keep it but show the metadata (see item 2), and
   record the Jini request.
10. **Low: one bad entry in a skill folder or one bad PATH directory fails the whole skill
    listing or skill detection** (`extensions-docs.md`, 939ee60f). Skip the bad entry, as
    the old code did.

## Look into (unverified, fix only if real)

Each file's "Unverified suspicions" list. Main items:
- A slide capture with large embedded photos may hit a URL size limit.
- An old `ffmpeg-transcode` row may show up in backups or Trash.
- The browser-eval approval handling now rethrows errors it used to swallow.
- Office and sheets commands may have lost their ToolInputError wrapping.
- Main-thread busy waits of up to 5 s from lock contention with the worker.

## Done means

- Every item is fixed, or proven not to be a bug, with a reason.
- Both gates pass.
- A browser-mode hand-check on a throwaway port and data dir: open a Library PDF, a DOCX
  and an XLSX, including one the reader refuses; ask the AI in chat to open a note by its
  ID; confirm notifications still send.
- Write the report to `development/refactor-sweep-fixes-report-2026-12-07.md`.
- Run `git pull --rebase`, then push fast-forward only to origin `codex/refactor`.
