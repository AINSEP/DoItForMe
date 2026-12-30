# Gmail on Jini (2026-12-26)

The Gmail plugin's tools now come from `@jini-ai/agent-plugins/gmail` 0.7.57 (`createMailboxTools`). The app keeps
`plugin.json` (identity, sign-in, secrets cards, schedule recipe), its skills, and `server.mjs` as the host.

## Saved accounts

The plugin id, server name, launch command, OAuth settings and vault binding are unchanged.
`gmail-upgrade.test.ts` exercises the saved token and tool grants across the switch.

## What changes for a user

- `mail.create_draft` and `mail.update_draft` no longer take `files`. Save the draft, then `mail.attach_file`,
  one file per call, each with its own approval. The type and size limits (PDF, CSV, PNG; 256 KB) and the Library
  sharing rules are unchanged. The old three-files-per-draft limit no longer applies.
- A draft with attachments cannot be rewritten (before, it could if every file was listed again).
- Saved tool permissions hold for search, list unread and read thread. Create, update and send must be allowed
  again, and the three new tools need allowing, because their argument schemas differ.
- The send review shows at most 8,000 characters of the body, then says how many were cut.

## Safeguards

- The Gmail server rejects send calls with a nonempty HTML note. The Jini review gaps below still block the migration.
- Draft deletion was removed. Main offered no delete action, and Jini verifies the message version before deleting by draft ID.
- The 64 KiB MCP result limit applies to managed Gmail only. The single-file Library handoff is limited to managed Gmail
  `mail.attach_file`. The existing handoff for managed tools declaring `files` keeps its grant and approval checks.

## Needs Jini

- Require the full body that will be sent to match the approved plain text. Jini clips the review at 8,000 characters
  and compares that excerpt before sending the full MIME.
- Refuse send when a single plain-text body cannot be verified, as on main. A payload without readable plain text or HTML
  can produce empty review fields, and Jini allows an omitted body to match an empty review.
- Accept approved Library files when creating a draft in one operation and when editing an existing draft with attachments.
  Main accepted up to three files on create and let users edit a plain-text draft when all existing attachments were supplied again.
- The Gmail manifest has no sign-in, credential or schedule settings.
- `createMcpToolServer` does not give a handler the request metadata, so Jini's `rpc.mjs` cannot receive the
  bytes approved for one call. The app keeps its stdio host.

## What ran

Every step of `ci.yml`, `package-smoke.yml` and `coverage.yml`, on Linux with Node 24. The first full run failed
one gate (two stale error-baseline entries for removed files); after removing them, gates, guard fixtures and
coverage (which reruns the tests) passed. Not run: `savant-task.yml`, a real Gmail account, AI evals, journeys.

This machine had no build of the pinned Playwright Chromium revision (1255) and installs were off limits, so
the browser tests ran on the preinstalled revision 1243.

## Review checks

On the merged branch, the workflow guard, React hook check, gates, guard fixtures, and pre-push check passed.
Focused Gmail server, Library handoff, and saved-grant tests passed. The first full-suite run found a stale
rationale entry for the old Library selector and missing pinned browser files. Restoring the original rationale
made the focused guard test pass. The pinned Chromium download returned HTTP 403, so browser retries used
system Chromium 156. Tool coverage used a workspace-local Xvfb. The privileged headless dependency and
FFmpeg installation commands could not run in this environment. FFmpeg was already installed.

## Merged 2026-12-30 (Jini 0.7.63)

This section replaces "What changes for a user", "Safeguards" and "Needs Jini" above where they differ.

- The three send-approval and draft-file gaps are closed in `@jini-ai/agent-plugins` 0.7.63.
- `mail.create_draft` and `mail.update_draft` take up to three Library files again, under the same rules and file card.
  A draft with attachments can be rewritten; the attachments are kept.
- `mail.attach_file` raises the file card. Main removed saved tool grants, so nothing has to be allowed again.
- Unchanged: draft deletion is filtered out, and a draft with an HTML version is sent from Gmail.
- Not run: a real Gmail account or AI evals.
- A draft with an HTML version now returns no send review. The Gmail result limit is 256 KiB (was 64 KiB); tests run a
  48,000-character Japanese body and a newline-only one through it.
