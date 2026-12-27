# Gmail on Jini (2026-12-26)

The Gmail plugin's tools now come from `@jini-ai/agent-plugins/gmail` 0.7.57 (`createMailboxTools`). The app keeps
`plugin.json` (identity, sign-in, secrets cards, schedule recipe), its skills, and `server.mjs` as the host.

## Saved accounts

The plugin id, server name, launch command, OAuth settings and vault binding are unchanged.
`delete_draft` joined the confirmation list; that used to drop the saved connection and its sign-in, so a change
to only that list now updates it in place. `gmail-upgrade.test.ts` proves a saved token still works after the switch.

## What changes for a user

- `mail.create_draft` and `mail.update_draft` no longer take `files`. Save the draft, then `mail.attach_file`,
  one file per call, each with its own approval. The type and size limits (PDF, CSV, PNG; 256 KB) and the Library
  sharing rules are unchanged. The old three-files-per-draft limit no longer applies.
- A draft with attachments cannot be rewritten (before, it could if every file was listed again).
- Saved tool permissions hold for search, list unread and read thread. Create, update and send must be allowed
  again, and the four new tools need allowing, because their argument schemas differ.
- The send review shows at most 8,000 characters of the body, then says how many were cut.

## Safeguards

- OWNER-DECIDE: Jini can send a draft with an HTML version once its note is approved. The app still refuses and
  says to send it from Gmail.
- Deleting a draft asks first, in chat, phone, scheduled and channel runs.
- Bundled sign-in plugins may return 64 KiB (was 16 KiB): a long non-Latin draft review was being cut, which
  made the draft impossible to send from chat.

## Needs Jini

- Create and update draft take no files, and cannot rewrite a draft that has attachments.
- The Gmail manifest has no sign-in, credential or schedule settings.
- `createMcpToolServer` does not give a handler the request metadata, so Jini's `rpc.mjs` cannot receive the
  bytes approved for one call. The app keeps its stdio host.

## What ran

Every step of `ci.yml`, `package-smoke.yml` and `coverage.yml`, on Linux with Node 24. The first full run failed
one gate (two stale error-baseline entries for removed files); after removing them, gates, guard fixtures and
coverage (which reruns the tests) passed. Not run: `savant-task.yml`, a real Gmail account, AI evals, journeys.

This machine had no build of the pinned Playwright Chromium revision (1255) and installs were off limits, so
the browser tests ran on the preinstalled revision 1243.
