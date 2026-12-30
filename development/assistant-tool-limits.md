# Assistant tool limits

Base examined: `119c48b39b82c9e8bf8db94cb310ee156b94bcd6` (`origin/main`). The review targeted current source and did not search Git history.

## Findings

- Typed chat accepts 64,000 characters per turn. The app contract feeds both the renderer and request validation. Jini's AG-UI parser bounds the number of history entries through a host input and has no per-message character cap.
- Library import and drop accept 40 files per batch. The native picker, registry inputs for paths and download receipts, and multipart transport use the same limit.
- PDF open accepts 20 files per batch in the native picker and web upload. The per-file size limit and the separate PDF merge limit still apply.
- Task connectors are forced read-only by the desktop turn snapshot and again by the task receipt dispatcher. The task type flag already defaults to false, with an explicit opt-in for Apply to Jobs. Keep current task dispatch until approved writes can be reconciled with active-attempt checks and receipts. The connector route already checks current grants and uses the Jini federation approval policy.
- Task browser access already exists. The task runner supplies `browserAccess`, and the desktop turn policy resolves the mediated background browser. The native plan blocks direct browser and file tools. Keep the mediated browser and native file sandbox.
- Sharing is required for general Library discovery. Main also supports scoped access through existing grants, such as approved IDs, attachments, active workspace PDFs, and eligible chat outputs. Keep the existing Library, PDF and sheet boundaries because blanket access would override the user's sharing choices.
- `files.read` checks the active Viewer item and returns a bounded excerpt. Keep the Viewer boundary. Jini provides a file-reader and read-tool builder, so this PR leaves reader replacement and pagination out of the app.
- `library.get` and `note.get` cap assistant text at 12,000 characters with no continuation. The sticky board already accepts an offset for board entries and returns the full stored text. Ordinary stickies are capped at 4,000 characters by both the app and the Jini Office wire schema. Jini lists a cursor-based file reader, `note_get`, and Office Stickies, so verify the shared interfaces before adding another paging contract here.
- Desktop chat already supports excerpts across past chats with `chat.search`. Full `chat.history` remains scoped to the current conversation for assistant callers. Keep that boundary pending an owner decision on access to full transcripts.
- `audio.read` hides credential IDs from agent callers. The UI-only `audio.save` commits preferences and credential bindings together. The audio host is queued for Jini; keep it intact and resolve a preference-only surface through that migration.

Jini check: reviewed the capability index, DevOps capability table, queued migration list, and the installed chat parser. The changes only tune app-owned limits and introduce no reader, storage, voice, or approval implementation.

## Verification

- Passed pre-push quick checks and the 24 focused chat, downloads, receipt and approval tests.
- Passed chat session, native PDF picker and multipart boundary checks at 64,000/64,001 characters, 20/21 PDFs and 40/41 Library files.
- Installed locked dependencies with pnpm 10.33.2. Local Node 24 matched CI. Corepack's initial download failed, so the pinned pnpm tarball was invoked directly.
- Local headless package and FFmpeg installation commands lacked privileged apt access. FFmpeg was already installed. Playwright's pinned Chromium download received HTTP 403 from the Cloud network policy.

## Opened and kept

- Opened larger typed messages, Library imports and drops, and PDF opens through the existing entry points.
- Kept Library, PDF, sheet, Viewer and chat access scopes because they enforce existing access decisions.
- Kept task read receipts, connector grants, mediated browser access and native permissions because they bound unattended runs.
- Kept the voice credential binding under the existing UI-only save flow because it commits settings alongside credential references.
- Kept payment, password and saved-key secrecy to protect credentials and financial data.
- Kept route authentication, path checks, SSRF protection and redaction as security boundaries.
- Kept approval cards and computer use in their existing paths for PRs #372 and #375.
- Kept the Full CLI access switches for shell, file writes, user MCP, subagents, user settings, web fetching, workflows and login environment. Defaults and enforcement use `@jini-ai/agent-runtime`.
- Kept engine-specific tool availability because engines without a scoped tool transport cannot enforce app grants.
