# Overnight bug fixes

Branch `fix/overnight-bugs-1226` starts at `3356c1a9` from `origin/main`.

## 1. First message in Chat

The initial engine-list wait already prevents submission and explains it. The app passes the inventory loading state as `disabled` in [ChatPanel.tsx](../../features/chat/src/react/ChatPanel.tsx#L189). In the published `@jini-ai/chat@0.7.51`, `dist/react/features/chat-pane/components/ChatPaneComposerArea.js:59` disables the composer and `dist/react/features/chat-pane/components/ChatPaneStatus.js:58` displays “Loading available CLIs” when no engine is available yet.

In the built browser host I held the initial inventory RPC, observed the disabled composer and the loading notice, pressed Enter, then released the response and sent a synthetic prompt. The reply arrived. The original `chat-stop-cards.test.mjs` also passed all three tests with its existing 20-second waits. The earlier CI log downloads returned HTTP 403. The reported stall did not reproduce, so its cause remains unconfirmed and this part has no app or package change. A recurrence needs the per-Enter and failure snapshots from the existing diagnostic to distinguish a missed submission from a stalled run.

## 2. Late Office editor activation

The new regression reproduced a stale workspace activation on the base. `doc.open` read the editor, waited for confirmation, then invoked a callback that still held the original run scope. The app now checks the live run instance and workspace revision before dispatching navigation and again before recording the active editor. The session checks cancellation before navigation and after editor confirmation. Workspace changes advance the revision even within the same millisecond.

The regression covers a changed workspace, a replaced run, cancellation, and a current run. `doc.create` and `sheet.create` already return a record and route without activation, as shown in [office.ts](../../features/notes-office/src/tools/office.ts#L68). The five targeted Office, turn policy, and approval test files passed all 43 tests.

## 3. Assistant commands that require an owner decision

- `schedule.reviewProposal` asks the owner to apply or dismiss a specific proposal. An apply card names an existing schedule if the scheduler would update it and shows the effective timing, status, job, delivery, and browser access. The approval is bound to the proposal and any matching saved configuration.
- `template.install` now returns `reviewId` for `template.commit`. Only the chat that prepared the review can request installation. Its card identifies the template, plugin enablement if needed, and collections it would create. The review is checked again when installed.
- `skill.enable` now accepts assistant requests with an owner card for the required terminal and file grants. It names the imported skill and its declared executables and describes the file access policy. Desktop Skills controls still use the existing enable action. The assistant must use an interactive app chat, and scheduled, phone, and channel runs are refused before an approval can be issued. Per-operation terminal and file approvals still apply.

The commands reuse the existing approval cards. Added command examples, usage notes, parity mappings, and browser-host behavior coverage. The targeted skill, recipe, and schedule card unit files passed all 20 tests. The approval-freshness and route-tool-parity checks passed.

The complete `behavior-b.test.mjs` and `behavior-e.test.mjs` rerun passed all 51 tests.

## 4. Older slide, login, and Library findings

All four were already covered on the base. A disposable browser-mode profile started with zero saved logins. Its first login write succeeded and persisted a vault row. An assistant lookup returned only the ID, site, and username. A synthetic assistant turn created a deck, exported it, verified the Library MIME type and PDF header, and renamed the Library item while retaining its extension.

- Slides PDF export is supported by [deck.export](../../features/documents/src/tools/slides/tools.ts#L160).
- The vault accepts first use without an existing key file and generates one during the first write. [Vault initialization](../../features/secrets-vault/src/adapters/secrets.ts#L27)
- Site-scoped saved-login lookup returns metadata only. [logins.list](../../features/secrets-vault/src/tools/login-commands.ts#L247)
- Chat can rename Library files with a Folders item key. [files.rename](../../features/library-media/src/tools/files.ts#L178) · [Library rename implementation](../../features/library-media/src/adapters/files/service.ts#L33)

## 5. Calendar date-range cost

Already fixed on the base. [taskEntries](../../plugins/agent/difm-calendar/src/core/sources.mts#L23) lazily computes the local date range once for all date-only tasks. Timestamped tasks still use instant comparisons. The [existing regression](../../plugins/agent/difm-calendar/src/testing/source-cost.test.mts#L5) checks 3,000 tasks across the New York spring offset change and observes one formatter construction. That regression and the desktop calendar-time file passed.

## 6. Chat masking cost

Measured isolated redaction work on 32 KiB and 256 KiB of synthetic prose, each with a mock credential-shaped value and a registered mock exact value. Each stage had 8 warmups and 40 measured calls on Node 24.22.3. Timings include the redactor and its wrapper call, without engine, transport, or SQLite time. The save and load stages received the already-masked output of the previous stage. The last two rows are a separate user-text control for the session ingress.

| Stage | 32 KiB median / p95 (ms) | 256 KiB median / p95 (ms) |
| --- | ---: | ---: |
| Final text masking | 1.194 / 2.234 | 6.330 / 8.124 |
| Save scrub over projected reply | 1.271 / 1.805 | 7.626 / 11.398 |
| Load scrub over saved reply | 1.518 / 2.240 | 8.081 / 10.094 |
| Session replay over an assistant reply | 0.001 / 0.003 | 0.001 / 0.014 |
| Card-aware user-text ingress | 2.282 / 3.276 | 20.142 / 24.010 |
| Strict user-text ingress after the card-aware stage | 1.204 / 2.287 | 8.428 / 9.952 |

Kept all passes. [Final projection](../../features/chat/src/adapters/chat-run-projection.ts#L230) masks only reply text. [Save and load](../../features/chat/src/adapters/chat-database.ts#L139) also handle nested values, restored history, and previously saved text against the current in-memory credential set. A mock placeholder survived the first session ingress masker and changed under the second, so they are not equivalent. Session replay already skips assistant text in `@jini-ai/chat@0.7.51`, `dist/core/user-text-redaction.js:90`. The benchmark verified both synthetic values were absent from the scrubbed message.

## Verification

Code and tests verified through `dbe64f950a90d1225b817c198be7fb00564cc3e5`. The branch targets `main` through [draft PR #352](https://github.com/AINSEP/DoItForMe/pull/352).

| Command | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` with pnpm 10.33.2 | Passed |
| `node development/scripts/check-react-hooks.mjs` | Passed |
| `node scripts/check-generic-placement.mjs` | Passed |
| `node scripts/check-jini-first-diff.mjs` | Passed |
| `node development/tool-coverage/allowlist.mjs` | Passed |
| `node --import tsx development/scripts/check-approval-freshness.mts` | Passed |
| `pnpm run parity` | Passed, 850 entries and zero classification errors |
| `pnpm run transport:check` | Passed |
| `pnpm run tools:check` | Passed |
| `pnpm --filter difm-desktop run gates` | Passed |
| `pnpm --filter difm-desktop run build:web` | Passed |
| `pnpm run features:check` | Passed |
| `pnpm run guards` | Initially failed on the Office regression’s cognitive complexity. Preserved all four cases and flattened the assertions in `dbe64f95`. The direct rerun with `node development/scripts/check-guards.mjs` passed. |
| `pnpm run playbook:check` | Passed |
| `pnpm run guards:fixtures` | Passed |
| `pnpm test` | Passed, 1,917 tests, zero skipped. This run exercised the flattened Office regression. |
| `xvfb-run -a pnpm run tool-coverage` | Passed, 184 tests across 24 files, zero skipped. Covered all 537 executable tools, with zero failures and zero demo claim gaps. `chat-stop-cards.test.mjs` passed again with the original waits. |
| `pnpm exec playwright-core install chromium` | Blocked by HTTP 403 from the browser download service. Browser checks used installed Chromium 156.0.8078.79. System FFmpeg was available. |
| `pnpm run check:quick` | Passed before each push |

The targeted calendar suite passed 10 tests and the history-redaction test passed. The private lessons tracker path was unavailable in this Cloud workspace.

## What needs a real run

The synthetic engine can prove the submitted prompt reaches the host and draws a reply under the tested readiness conditions. A real-engine occurrence with the per-Enter snapshots can establish the cause of the intermittent first-message stall. A native desktop run can verify the full focus and navigation sequence while switching workspaces during editor startup. Tests exercised the approval relay and background grant refusal with fixtures. A paired device and a real connected browser account are needed to verify live delivery and autofill behavior.
