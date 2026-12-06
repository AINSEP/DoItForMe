# Inbox triage refresh · 2026-12-05

Ported the inbox-triage feature from `old/inbox-triage` (`ed73c3e`) onto `main` (`8e2640b`). The Inbox now has an Email queue alongside Tasks and Phone runs.

- Refresh stages a bounded batch of recent Gmail and IMAP messages as local review cards. Cards are ranked, deduplicated by account and message, and keep their draft and decision on later refreshes.
- The review shows a plain-text source excerpt, editable priority and local draft, and optional follow-ups. Approve saves the draft locally and creates only the selected To-dos. Dismiss creates none. Neither action sends mail or writes a remote draft.
- Gmail reuses its existing sign-in. IMAP is a separate, read-only TLS connection using the existing vault. For a daily refresh, the Morning Triage skill uses the existing Schedules flow and asks the scheduled run to return only counts and connection status.
- The UI uses the typed command bridge. Chat can discover queue state, card IDs and revisions, open each pane, stage or edit a card, and propose its review for owner approval. Routes, pagination and renderer actions are in the parity manifest.

## What changed from the old branch

- Kept the ranked queue, local drafts and review, source previews, Gmail and IMAP reads, schedule guidance, and the three synthetic scenarios. The scenarios now use the current isolated eval host and command bridge.
- Reused main's Gmail OAuth, chat-based Gmail triage, task and credential flows, themes, Inbox navigation and scheduler. Dropped duplicate Gmail setup copy, the dedicated triage IPC/preload/browser bridge, the development fixture environment variable, and the original run report.
- Dropped the old task type's app-wide external-tool restriction. Inbox Triage itself has no remote writes and does not change the permissions of unrelated workflows.

## Verification

- `npm run gates` passed, including lint, type checks, desktop and renderer builds, 602 classified routes and IPC actions, the i18n check, and the playbook fixture check. The only change to the existing eval-isolation guard was extracting its Claude argument assertion to satisfy the lint limit without weakening it.
- Hand-checked the rendered browser app in fresh data directories on ports 5273 and 5274. Confirmed Tasks and Phone runs still navigate, the disabled-plugin route opens Agent Plugins, and Mail connections opens the existing dialog. Saved a dummy IMAP account entry in the throwaway vault and confirmed it was masked. The Schedules button opened the existing workspace.
- With 35 synthetic messages, confirmed ranked staging, both page directions, Reviewed offsets independent of the Tasks queue, the Pending and Reviewed views, source previews and all review tabs. HTML-like message text stayed literal. Verified the Gmail URL without opening a real account, and that IMAP did not offer an external link. Edited a draft and priority, approved with one of two follow-ups selected, approved without follow-ups, dismissed a card, and refreshed without duplicating cards or replacing the edited draft.
- Hand-checked the registry with an agent caller and synthetic mail. Confirmed reading accounts/messages, navigation and active card context, rejecting a stale revision, declining and accepting owner approval, and creating only the selected To-do with its due date.
- The Cloud proxy rejected Playwright's bundled Chromium download with HTTP 403. The browser hand-check used the Cloud machine's installed Chromium 156 through Playwright, with no owner profile.
- Submitted a synthetic hands-on prompt in the app assistant. Codex CLI returned “Reconnecting... waiting for network (Connection failed: error sending request)” before any triage command ran. Live chat completion, real Gmail and IMAP connections, scheduled execution, and native packaging were not verified. No automated test suites, scripted journeys, or AI evals ran. No real mail, documents, or screenshots were committed.
