# Hermes capability wave 1

Base branch `cloud/wave1-base` at `82d1668`. The implementation follows the repository's [Hermes walkthrough](../docs/research/hermes-code-walkthrough.md#5-curated-facts-without-bloated-prompts), [chat recall design](../docs/research/hermes-to-jini-modules.md), and [delivery recovery notes](../docs/research/hermes-architecture.md#45-cron-and-scheduling).

Memory defaults existing entries to **All runs**. New assistant proposals start scoped to their source chat and can be edited before acceptance. Runs receive up to eight accepted entries within a 2,200-character budget. Chat recall indexes user and assistant message text in `chats.db` and maintains the index alongside message changes.

Schedules use the existing notification outbox. A successful run, its watch baseline or task draft, and any queued delivery settle in one database transaction. A delivery stays bound to its original destination and payload. Desktop and browser toasts show a short preview and open the saved run. Channel messages are capped to fit a single send. An RSS, Atom, or page watch establishes its baseline on the first poll. Existing plugin feed readers continue to report unseen entries.

## Hand-check list

Use a disposable DIFM profile and test channel pairings.

- [ ] Ask a tool-capable assistant to remember a benign preference. In **Memory → Candidates**, edit its text and scope before accepting it. Confirm the edited entry stays in review until accepted, then appears under **Saved**.
- [ ] Start a new turn in the source chat and a turn in a different chat. Confirm only the source chat recalls the scoped preference. Change the scope to **All runs** and check a scheduled prompt and each installed engine. Verify that forgetting the entry removes it from subsequent run digests.
- [ ] Try a dummy credential assignment such as `api_key = synthetic-handcheck-value` through both the memory editor and the proposal tool. Confirm neither saves.
- [ ] With pre-wave chat history, open the chat history sidebar and search for a phrase in an older chat. Check the ranked snippets, then follow two different results within the same chat. Copy an exact link, open it again, and confirm it focuses the corresponding user or assistant message. Ask an assistant to use `chat.search` with the same phrase.
- [ ] Search with punctuation and non-English text. Edit a message or remove its conversation through the existing history lifecycle and confirm stale content no longer appears in recall.
- [ ] Create a **One-time reminder** with desktop delivery a few minutes ahead. Check the toast and opened run log, then wait past another scheduler tick and reopen the app. Confirm there is one occurrence. Close the app across a second reminder's due time and confirm one catch-up after reopening.
- [ ] Schedule a harmless prompt with desktop delivery. Repeat with each paired messaging plugin available in the profile. Confirm the run holds the result and each selected destination receives its own saved payload. Disable a paired plugin after saving a schedule and inspect the run's separate delivery status.
- [ ] For a known failed or unavailable send, restore the original route and click **Retry delivery**. Confirm the attempt count increases on the same delivery while the run ID, output, and engine invocation stay fixed. With a disposable transport that can hold a send open, force-close DIFM while the send is in progress. Reopen and confirm **Unknown** appears and the app leaves the possible send for review.
- [ ] Watch a controlled public page and a controlled RSS or Atom feed. Confirm the first poll saves a baseline and a repeated poll stays quiet. Change the page and add, update, or remove feed entries. Confirm the next poll logs and delivers a diff. Check that an invalid feed or failed fetch preserves the last baseline.
- [ ] Read the sleep note on **Schedules**. Enable tray or menu-bar residency, close the window, and check that a due reminder still runs. Reopen from the tray, then choose **Quit Do It For Me** and confirm work stops. On an installed default-profile build, enable **Start Do It For Me at login**, sign out and in, and check that DIFM starts. Disable both options and check that closing the last window exits and the login item is removed.

Automated verification is limited to `npm run gates`. The checklist is for hands-on follow-up.
