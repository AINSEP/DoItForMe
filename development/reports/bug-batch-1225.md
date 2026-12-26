# Bug batch verification

Base revision was `86a63977` on `main`. Each part was checked against that revision.

## 1. Browser sign-in on Plugins

- **Cause.** The OAuth adapters already refused incomplete Google client setup. The package action handler rendered that refusal above the list. Unexpected authorization errors were wrapped before reaching diagnostics with the plugin identity.
- **Fix.** The clicked card renders the refusal beside its sign-in button. Gmail and Google Calendar setup guidance has Spanish copy and handles the transport's refusal wrapper. Unexpected OAuth failures log the plugin and a redacted reason.
- **Commits.** `2b869cb7`, `55cde7b4`, `89f259b4`, `193b4f6f`.
- **Verified.** The package-list DOM test clicks the button with a missing-key refusal and checks that translated guidance appears on the clicked card. The Gmail adapter tests exercise missing and partial setup, mocked successful sign-in, and redaction of an unexpected failure.
- **Could not verify.** Real Gmail or Google Calendar accounts, an actual consent screen, and the packaged desktop Plugins page.

## 2. Memory review

- **Cause.** Whole-word matches for `post` and `budget` treated ordinary noun phrases as risky.
- **Fix.** Exempted clear blog-post and post-office noun phrases and time budgets. Ambiguous uses stay subject to review, along with action words and money amounts.
- **Commit.** `9c54d5f7`.
- **Verified.** Three focused policy tests passed. They cover harmless examples, a mixture of harmless phrases and actionable requests, and monetary amounts. Inspected the desktop suite's existing held cases against the revised rules.
- **Could not verify.** A real learning review in the running app.

## 3. First chat answer

- **Already guarded on main.** `AssistantChat` waits for a saved selection and a conversation. `AssistantPane` passes `disabled` while chat or inventory is loading. The installed ChatPane disables the composer and guards submission on the same setting. The suspected early Enter path cannot accept a draft and silently drop it while inventory is loading. The coverage helper's Playwright fill waits for an editable textarea.
- **Commit.** None.
- **Verified.** Traced the renderer and installed ChatPane code from inventory state through the input and submission guards.
- **Could not verify.** The cause of the recorded timeout or the unusually slow next test. Reproducing those timings needs the built app and the synthetic engine fixture.

## 4. Meeting approval wording

- **Cause.** The meeting dialog used the preview title directly. The shared title helper handles previews that repeat their own confirm label, as the Action Items creation preview does.
- **Fix.** The meeting dialog uses `approvalTitle`, the same helper as the standard approval window.
- **Commit.** `78c8b6e1`.
- **Verified.** Traced the preview and command copy into the shared helper. The meeting component passed the scoped Rust check and Oxlint.
- **Could not verify.** The native approval dialogs in a running desktop app.

## 5. Main-process stalls

- **Calendar.** All-day task filtering created one date formatter per dated task. It now calculates local date bounds once per range. The regression test checks a timezone transition and counts one formatter for 3,000 tasks.
- **Sheets.** An append indexed and copied every existing cell even after it had chosen a position beyond the last row and intersecting merges. It appends onto the owned cell array after checking dimensions. A 10,000-row test checks that the existing array and cells are preserved and that the append lands in the correct row. Full-workbook parsing, formula calculation, and persistence still run in the process that handles the edit. Eliminating those costs needs a storage or worker design with revision and formula semantics.
- **Module loading.** First-turn browser selection previously loaded Playwright synchronously to discover its executable path. Default path discovery now runs in a worker, and the main process loads Playwright when an operation launches Chromium. The focused test verifies the main-thread module cache remains empty after discovery. The initial startup module graph and lazy jsdom work for DOM-backed document operations still need profiling and a broader change.
- **Shared-library gaps.** The reported per-string matching in the shared core redactor and whole-result redaction in the shared daemon belong in their respective libraries. First-use performance within Playwright and jsdom belongs in those dependencies. Their versions and code were left as they were.
- **Commits.** `0fe60a42`, `d5ba1ee0`.
- **Could not verify.** Actual watchdog timings, packaged Electron worker resolution, or end-to-end writes of large formula-heavy sheets.

## 6. Credential declaration incidents

- **Cause.** This incident comes from reading and parsing package manifests. Its call path has no OS keychain dependency. The known historical Gmail manifest issue was already fixed on main. In this checkout, all bundled manifests parsed successfully. Missing optional card declarations and manifestless agent skill packages already return empty results. A declared file that is unreadable or invalid still reports an incident, but its warning previously omitted the reason.
- **Fix.** Retained the parser's specific reason and added it to the local redacted warning with the plugin ID. The incident keeps its existing fixed classification and deduplication.
- **Commit.** `ac1feb79`.
- **Verified.** Three declaration tests passed, covering missing optional declarations and deduplicated real failures. The invalid declaration test checks that the local warning identifies the field the parser refused.
- **Could not verify.** Which packages caused all of the historical incidents or whether their frequency reaches zero in a fresh real evaluation.

## 7. Memory diagnostic incident

- **Cause.** The sampler already catches thrown OS and Electron reads. A returned sample that violated the command output schema would fail command serialization outside the sampler's catch. It is possible for an inconsistent native sample or subtotal to violate that schema. The cause of the one historical incident remains unknown.
- **Fix.** Validate the snapshot inside the sampler. A bad sample follows the same unavailable-reading fallback and reports the original error, including validation details.
- **Commit.** `7605cd2d`.
- **Verified.** Four memory tests passed, including an injected host metrics exception that retains its original reason and returns the unavailable snapshot.
- **Could not verify.** The single recorded incident and native metrics from Electron on macOS or Windows.

## 8. Evaluation approvals

- **Cause.** The harness tracked one card at a time, could reject a second matching review, relied on one iframe layout, and could finish after a saved reply without proving that the approval decision was saved.
- **Fix.** Track pending IDs through the turn, match semantic actions within the identified card, keep the exact AINSEP destination and action checks, and repoll before treating a saved reply as final. An expired, unanswered or unrecorded approval required by the harness errors before outcome checks. The external driver uses the same turn path and needed no driver-specific change.
- **Commits.** `c1bdfb67`, `b825e288`.
- **Verified.** Nine inert-DOM unit tests passed, covering multiple and late cards, changed markup and labels, missing or expired decisions, and exact AINSEP fixture matching with receipt verification.
- **Could not verify.** Whether the four outcome checks now pass in a real evaluation. No AI model or real evaluation ran.

## Scoped checks

Oxlint passed on the changed code. The Rust checker passed for Extensions, Learning, Views Design, and the changed Calendar and Meetings components using workspace source resolution. The Desktop package check reached existing sheet format inference errors in `features/documents/src/core/sheets-service.ts` under workspace source resolution and did not complete cleanly. Focused tests ran from source without a whole-repository build.
