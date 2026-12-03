# Inbox triage · 2026-12-02

Work Inbox now stages Gmail and IMAP messages into a prioritized queue with source previews, local reply drafts, and proposed follow-ups. IMAP uses the existing vault and read-only TLS transport. Each account and message pair maps to one task in SQLite. Reviewing a card can add selected local To-dos, and later refreshes preserve the reviewed draft. The initial ranking and draft are rule-based. The assistant can revise them in chat.

Gmail reuses the existing OAuth sign-in. To run triage daily, create and approve a prompt schedule with Claude Code or Codex that invokes `triage.refresh` once. The scheduled command returns counts and connection status. Email bodies stay out of the schedule prompt and run output.

## Commands

- Mailbox reads — `mailbox.accounts`, `mailbox.list`, `mailbox.read`
- Queue and navigation — `triage.context`, `triage.list`, `triage.get`, `triage.open`, `triage.source`, `triage.openSource`
- Staging and review — `triage.refresh`, `triage.upsert`, `triage.update`, `triage.review`

## Verification

- `npm ci`, the sortable-nav workspace build, and `npm run gates` passed.
- A seeded command check exercised Gmail and IMAP reads, ranked staging, assistant-requested review approval, local To-do creation, and draft preservation on rerun.
- The browser-mode host on `localhost:5231` passed a synthetic bridge hand-check with 35 messages across two pages. It verified credential setup, source IDs and links, priority and draft edits, stale revision rejection, approval, dismissal, and duplicate-free refresh.
- Bundled Chromium and compatible headless shells exited before rendering a page in this sandbox. The visual click-through remains unverified. The sandbox denied signaling the development web host by its exact PID, 48569, and it was still listening at the final check.
- Three eval scenarios cover ranking and reruns, review and direct To-do creation, and morning schedule setup. Live mailbox sign-in, real AI turns, and scheduled execution remain for coordinator verification. No automated suites or AI evals ran.
