# Savant audit · 19 December 2026

## Verdicts

| PR | Revision reviewed | Verdict | Reason |
|---|---|---|---|
| #93 | main `7fb63d7c` | FIX | A task can lock while its trash confirmation remains actionable. |
| #94 | main `7fb63d7c` | KEEP | Later bumps supersede the pins. The current trace declaration and runtime import agree. |
| #58 | `09859ea5` | FIX | Keep the grading split, correct false verdicts and fixture checks, and bound diagnostic storage. |
| #60 | `600109e8` | FIX | Denial clears the grant but the new regression suite misses CI. |
| #61 | `5d0ad8fc` | FIX | Concurrent conversations still share one completed turn and one external approval slot. |
| #62 | `1d2662d9` | FIX | A stale deadline mislabels a fresh decision and the native timeout assertion misses that behavior. |
| #63 | `ccb90bb5` | FIX | Bare names silently prefer a root folder over a nested namesake. |
| #64 | `ded69cc0` | KEEP | Injected hooks reach the rendered controls and the tests check translated text and tab selection. |
| #65 | `c1612923` | FIX | The test job misses the new suites and two editor tests exceed the complexity limit. |
| #66 | `b2a3a511` | FIX | The viewer forwards the hook correctly but its regression test misses the default suite. |
| #67 | `8f2d7d3c` | KEEP | Discovery covers feature and package tests and propagates child failures. |
| #68 | `05ed9589` | FIX | The JSONC reader loses providers after a carriage-return line ending. |
| #69 | `41079910` | REWRITE | Uncontrolled resource consumption. |
| #70 | `b19893ee` | KEEP | Signed copies retain the chat-link check and the tests cover both outcomes. |
| #71 | `113ec308` | FIX | The importer can create a separator task and silently discard an invalid row. |
| #72 | `afc08a24` | FIX | The office override outlives the active document and can outlive the run. |
| #92 | `f5144391` | FIX | The keyboard trap depends on listener timing and the drop adapter loses read errors. |

Reviewed all 17 `gh pr diff` outputs. Locations below use the revisions above. For #93 and #94 I checked the surviving files on main, including the trace entry and lockfile. The old switch component and stylesheet are deleted. Open heads were assessed independently, so #67 does not count as installed on #65 or #66.

I checked installed Jini README and CAPABILITIES files where present, plus the published hook and registry implementations at the versions used by #92 and #61. No additional duplicate implementation was verified. I ran 35 isolated #58 compatibility, preflight and outcome tests from Git objects in Node 24. All passed. Separate probes exposed cases below. No live engines or full desktop suite ran. Complexity uses ESLint's classic rule with a maximum of 10, including optional chains. Counts cover changed functions, with inherited complexity identified separately.

## Findings

### Merged code

**T04 · P2 · #93** — `features/tasks/src/react/board/TaskDetails.tsx:101-105`. Only the trigger reflects the execution lock. Open Trash on an idle task, then refresh the detail with a running attempt. Confirm still looks available, closes the dialog and silently skips deletion. Disable confirmation on lock and announce why, or dismiss with a specific coded explanation. Keep the final guard.

### Evaluation harness

**E07 · P2 · #58** — `evals/lib/compatibility.mjs:38-49`. Lowercase spelling is treated as engine membership. The probe with permission true and engine `unknown` returned success, while the runner rejects it at `evals/run.mjs:506-508`. Check membership in an explicit supported set before applying per-engine model rules.

**E03 · P2 · #58** — `evals/lib/compatibility.mjs:176-178`. Boolean coercion grades a Promise as success. An async assertion returning false produced pass for an incorrect reply. Require an actual boolean or await the result. Give missing or unsupported assertions a stable error code.

**E08 · P2 · #58** — `evals/lib/preflight.mjs:52-59`. Greedy matching consumes the first eligible event. With two meetings of the same title, a title-only expectation followed by one requiring the first ID falsely reports that ID missing. Use one-to-one matching that can reassign earlier matches.

**E09 · P2 · #58** — `evals/run.mjs:352-356` and `evals/run.mjs:369`. Seed verification omits the end time twice, although the calendar reader supplies it and preflight supports it. An event ending an hour early passes with unchanged ID, title and start. Verify the returned end against storage and carry it into the second check.

**E04 · P2 · #58** — `evals/lib/drop-files.mjs:42-49` and `evals/run.mjs:361`. Two same-name drops without returned IDs can both claim the same new item. The recorder then collapses the duplicate ID, so one missing seed passes. Consume matched IDs once per batch, pair specs by index and require one item per expected file.

**E05 · P3 · #58** — `evals/run.mjs:83-87` and `evals/run.mjs:422`. A long-lived shared page retains every first-line error, including arbitrarily long lines. Repeated renderer exceptions keep growing the array after each case. Reset the case buffer and cap both count and message length, retaining an overflow count.

**E02 · P2 · #58** — `evals/lib/outcome.mjs:31-33` and `evals/run.mjs:639`. The new classifier throws while serializing a rejection containing a BigInt or cycle. The caller also dereferences `message.replace` before classification, so a string rejection aborts the run. Normalize unknown failures once to bounded, coded, safe text and use it throughout failure reporting.

**E06 · P3 · #58** — `evals/lib/outcome.mjs:17-24`, `evals/lib/server.mjs:63,70`, `evals/lib/failure.mjs:7-9` and `evals/lib/drive.mjs:250`. A click timeout without a string code produces an uncoded generic Error. Preflight and host startup failures also lack domain codes. Assign stable codes by operation and preserve the original cause.

### Conversation and file handling

**A05 · P2 · #61** — `features/chat/src/adapters/chat-session.ts:105`, `features/chat/src/adapters/chat-session.ts:129-145`. If A and B overlap and finish in that order, B replaces A as the sole replay candidate. Reconnecting to A by parent ID throws, and resending its original input can start it again. Retain bounded recent completions keyed by owner, conversation and run. Consult them before starting work.

**A01 · P2 · #61** — `features/chat/src/adapters/chat-session.ts:205-208` and `features/chat/src/adapters/chat-ag-ui-approvals.ts:14,59-60`. Two external conversations can run concurrently but the shared resume registry admits one interrupt globally. While A waits, B resolves false without showing its prompt. Give each conversation a separate slot under a finite global limit and report capacity explicitly.

**A03 · P2 · #62** — `features/extensions/src/adapters/external-mcp-confirmation.ts:45-58,63-65`. After the first 90 seconds, a user can request another review and decline it immediately. The observer records expired because the original native timer is still consulted. Track the actual chat outcome separately from the native deadline.

**A04 · P3 · #62** — `features/extensions/src/adapters/external-mcp-confirmation.test.ts:42-46`. The test checks signal identity and then aborts the parent. A composite containing only the parent passes even if the native deadline is removed. Advance an injected deadline while the parent remains live and assert expiry independently.

**F01 · P2 · #63** — `features/library-media/src/tools/files.ts:70-73,144`. With both Archive and Projects/Archive, bare Archive resolves to the root before the uniqueness check. Even /Missing/ can fall back to a nested Missing because separators are stripped first. Preserve explicit path intent, check all bare-name matches, and offer an absolute path or ID for disambiguation.

**A02 · P3 · #61, #62** — `features/chat/src/adapters/chat-approval-cards.ts:161,232,254,300,323` on both heads and `features/chat/src/adapters/chat-session.ts:109` for a duplicate run on #61. A second same-thread prompt and an answer to a closed exchange throw plain translated Errors without a stable code. Give busy and expired exchanges distinct codes and actionable messages so clients can distinguish waiting from requesting a fresh card.

### Tests and adapters

**T01 · P3 · #60, #61, #62, #63, #65, #66, #69** — `package.json:19-20` and `apps/desktop/package.json:18` on each head. Excluded tests include #60 `features/chat/src/adapters/chat-approval-grants.test.ts:10`, #61 and #62 `features/chat/src/adapters/chat-choice.test.ts:61`, #63 `features/library-media/src/tools/files.test.ts:37`, #69 `features/extensions/src/adapters/external-mcp.test.ts:36`, #65 `features/learning/src/adapters/service.test.ts:43` and #66 `features/library-media/src/testing/ViewerPage.test.tsx:58`. The default test job runs selected regressions, task goals and desktop tests. Breaking any of these assertions leaves that job green. Use #67's discovery and ensure TSX runs with the renderer loader.

**T02 · P3 · #65** — `packages/mcp-oauth/test/sqlite.test.ts:19-24,34-40`. The fake sealer returns its input in the envelope. A round-trip assertion alone cannot verify that the two expected calls occurred. Use an opaque test envelope and independently assert the stored value, call counts and binding context.

**T03 · P3 · #65** — `features/learning/src/adapters/service.test.ts:10`, `packages/mcp-oauth/test/sqlite.test.ts:14`, `packages/memory/test/sqlite.test.ts:14,75`. The in-memory SQLite fixtures never close their connections. Repeated setups retain native resources until garbage collection or process exit. Register teardown at allocation, including for failed assertions.

**F02 · P2 · #68** — `features/chat/src/adapters/desktop-agent-runtime.ts:91-97,119`. A JSONC line comment consumes everything up to LF. In a CR-only file a valid provider after the comment disappears, parsing fails and the picker gets no IDs. End line comments at either CR or LF, preserving quoted text.

**F04 · P2 · #71** — `features/tasks/src/adapters/tasks/tracker.ts:80-81`. A final notes cell ending in an escaped pipe with no outer border loses the pipe and retains a backslash. Recognize escapes before stripping table borders.

**F05 · P2 · #71** — `features/tasks/src/adapters/tasks/tracker.ts:75-83,126,179,252`. After a Markdown header and separator, a bad status on line 3 is reported on line 2. Skipping CSV blank lines also shifts diagnostics. Preserve physical source lines through parsing.

**I01 · P2 · #71** — `features/tasks/src/adapters/tasks/tracker.ts:80-83`. A valid two-column Markdown delimiter with a single dash in each cell becomes a row titled `-`. The parser probe returned three rows for a header, delimiter and one task. Recognize short and aligned delimiters in the header position only.

**I02 · P2 · #71** — `features/tasks/src/adapters/tasks/tracker.ts:70,125-127,42-45`. The alias lookup accepts inherited properties. An unknown status matching an inherited method resolves to a function, bypasses the unknown-status error and is later dropped by schema validation when another row is valid. Use a Map or own-key check and surface the line-specific validation error.

**F07 · P2 · #72** — `apps/desktop/src/main/composition/bridges/views-chat.ts:22-27,40`. The last opened ID overrides a newer workspace selection. Open A, update the live workspace to B and request the current document. The bridge still supplies A. Invalidate the override on a newer workspace change and preserve the snapshot-only case.

**F06 · P3 · #72** — `apps/desktop/src/main/composition/bridges/views-chat.ts:22-25,40`. An entry is removed only on another lookup after scope loss. Runs ending after opening a document leave one entry each indefinitely. Bind storage to the run lifetime and release it on completion or cancellation.

**F08 · P1 · #92** — `apps/desktop/src/renderer/components/workspace-overlay-focus.ts:25-35`. The first document listener queues a ref reset. For native keyboard input a microtask checkpoint can run before Jini 0.7.12's next listener reads the ref. Tab at the last preview control then escapes. A synchronous synthetic dispatch can mask this. Attach the trap to a stable mounted modal ref for the entire open interval.

**F09 · P2 · #92** — `apps/desktop/src/renderer/components/FileDrop.tsx:12-19,42`. Jini 0.7.12 expands directories asynchronously and exposes a failed read as `dropReadError`. The adapter returns only hover state and handlers. An unreadable folder produces neither an import nor an explanation. Surface a coded read error with reset, or use the current Jini native-files mode for the original native-only behavior.

### Complexity above 10

Each row is a P3 finding. The indicated functions fail a maximum-10 check on their heads. The scenarios identify the branches to preserve when splitting them. Scores in parentheses are measured values.

| ID | PR | Location and score | Scenario and fix |
|---|---|---|---|
| C01 | #58 | `evals/lib/compatibility.mjs:38` policyAdmission (15), `evals/lib/compatibility.mjs:77` dispatchEvidence (31), `evals/lib/compatibility.mjs:132` classifyReceipt (24), `evals/lib/compatibility.mjs:181` turnRecord (21) | A model mismatch with duplicate receipts crosses several gates. Separate policy, invocation, provenance and settlement checks. |
| C03 | #58 | `evals/lib/drop-files.mjs:24` dropFiles (23 → 28), `evals/run.mjs:336` seedLocalCalendar (13), `evals/run.mjs:374` casePreflight (16) | A later batch fails after earlier seeds succeeded. Separate batch import, fixture verification and host checks. |
| C04 | #58 | `evals/lib/outcome.mjs:58` classifyError (11), `evals/lib/report.mjs:26` group callback (13), `evals/lib/report.mjs:81` diff (11 → 13) | A group combines a pass, a harness error and an app failure. Extract grade precedence and regression ranking. |
| C06 | #58 | `evals/run.mjs:407` runOne (90 → 99), `evals/run.mjs:553` beforeTurn (15, inherited) | A calendar edit occurs between turns before capture fails. Extract setup, turn preparation, checks and capture stages. |
| C05 | #58 | `evals/run.mjs:638` failed (27 → 33), `evals/run.mjs:226` openApp (13, inherited) | A reused page fails during setup. Separate page lifecycle, failure evidence and metric collection. |
| C02 | #58 | `evals/lib/drive.mjs:167` waitTurn (78, inherited) | A click times out after delivery. Isolate approval polling, fallback and terminal-state decisions. |
| C07 | #65 | `packages/editor/test/word-extensions.test.ts:17` (21), `:30` (12) | Missing attribute hooks take repeated optional branches. Assert required hooks once in a helper and separate parse and render cases. |

### Security

| ID | Severity | PR | Location | Class |
|---|---|---|---|---|
| E01 | P1 | #58 | `evals/run.mjs:85,646,820-821`, `evals/lib/outcome.mjs:64-65`, `evals/lib/report.mjs:120,123,159` | Sensitive information in logs and reports |
| F03 | P1 | #69 | `features/extensions/src/adapters/external-mcp-connection.ts:8`, `features/extensions/src/adapters/external-mcp.ts:23-28,71`, `plugins/agent/ainsep/catalog.mts:30,49` | Uncontrolled resource consumption |

## Sol fix jobs

Security work is excluded from the public job descriptions. Budgets are ceilings for additions plus deletions, including tests. File names in the same row share the stated directory unless qualified. For every C finding, run the classic complexity rule on the listed functions and their replacements. Assert a maximum of 10 alongside the behavior checks. Use synthetic inputs throughout.

| Branch | IDs | Files | Lines | Acceptance tests |
|---|---|---|---:|---|
| `fix/savant-task-lock-1219` | T04 | `features/tasks/src/react/board/TaskDetails.tsx` and `TaskDetails.test.tsx` | 140 | Open Trash, refresh to waiting, then running. Verify an explanation and no actionable confirmation. Unlock and verify a fresh confirmation deletes once. |
| `fix/savant-evidence-1219` | E07, E03, C01 | `evals/lib/compatibility.mjs` and `compatibility.test.mjs` | 470 | Reject unknown lowercase engines. An async false assertion cannot pass. Competing finals stay ambiguous and unverified stops cannot establish identity. |
| `fix/savant-seeds-1219` | E08, E09, E04, C03 | `evals/lib/preflight.mjs`, `preflight.test.mjs`, `drop-files.mjs`, `evals/run.mjs` | 450 | Reverse the two meeting expectations and require success both ways. Change just the stored end and require failure. Two identical names with one new ID must fail, including across batches. |
| `fix/savant-grades-1219` | E02, C04 | `evals/lib/outcome.mjs`, `outcome.test.mjs`, `report.mjs`, `evals/run.mjs` | 320 | Feed string, BigInt and circular rejections through failure reporting. Require a coded attempt and a next case. A mixed group must retain its app failure and exclude harness errors from the pass denominator. |
| `fix/savant-turn-stages-1219` | C06 | `evals/run.mjs`, `evals/lib/run-stages.test.mjs` | 590 | Exercise setup refusal, a mid-turn calendar change and trace failure after a failed check. Verify phase, one edit and preserved fail. Enforce the function limit after the seed job. |
| `fix/savant-page-errors-1219` | E05, C05 | `evals/run.mjs`, `evals/lib/page-errors.test.mjs` | 360 | Reuse a page for successive cases. Assert storage caps, one listener, a clean next case and retained current-case failure evidence. |
| `fix/savant-approval-click-1219` | E06, C02 | `evals/lib/drive.mjs`, `failure.mjs`, `server.mjs`, `outcome.mjs`, `approval-click.test.mjs` | 460 | Require distinct preflight and spawn codes. Simulate an uncoded timeout with the same card pending and require the stable code. When delivery already succeeded, require zero resubmissions. |
| `fix/savant-chat-replay-1219` | A05, A01 | `features/chat/src/adapters/chat-session.ts`, `chat-ag-ui-approvals.ts`, `chat-session.test.ts` | 450 | Finish A then B and replay A by parent and original ID with no new execution. Park two external chats, answer in reverse order and verify both receive exactly their own decision. |
| `fix/savant-card-errors-1219` | A02 | `features/chat/src/adapters/chat-approval-cards.ts`, `chat-choice.test.ts`, `chat-owner-plan.test.ts`, `chat-session.ts`, `chat-session.test.ts` | 190 | Check distinct stable codes for a duplicate run, a second prompt and a stale answer in two locales. Keep the original pending exchange answerable. Apply once to the shared card changes. |
| `fix/savant-review-clock-1219` | A03, A04 | `features/extensions/src/adapters/external-mcp-confirmation.ts`, `external-mcp-confirmation.test.ts` | 220 | Advance a fake clock through expiry, retry and decline. Require declined. Independently expire native review at 90 seconds with a live parent and require expired. Removing the timeout must fail the test. |
| `fix/savant-folder-choice-1219` | F01 | `features/library-media/src/tools/files.ts`, `files.test.ts` | 130 | Bare Archive must report both candidates. Explicit /Archive selects the root. /Missing cannot select a nested folder. |
| `fix/savant-suite-discovery-1219` | T01 | `package.json`, `development/scripts/lib/test-suites.mjs`, `development/scripts/run-feature-tests.mjs`, `test-suites.test.mjs` | 230 | Reuse #67. Assert default selection includes every T01 suite exactly once. A failing fixture in either workspace must make the parent exit nonzero. |
| `fix/savant-editor-tests-1219` | C07 | `packages/editor/test/word-extensions.test.ts` | 130 | Check the limit on each test callback. Missing parser or renderer must fail, as must an invalid indent clamp or orientation fallback. |
| `fix/savant-jsonc-lines-1219` | F02 | `features/chat/src/adapters/desktop-agent-runtime.ts`, `apps/desktop/src/main/desktop-agent-opencode-providers.test.ts` | 100 | Read equivalent CR, LF and CRLF fixtures with a line comment before provider data. Expect identical IDs and intact quoted comment markers. |
| `fix/savant-tracker-rows-1219` | F04, F05, I01, I02 | `features/tasks/src/adapters/tasks/tracker.ts`, `apps/desktop/src/main/tasks/todo-tracker-import.test.ts` | 320 | Preserve a trailing escaped pipe and verify physical line numbers after blank lines and separators. Short aligned delimiters produce only the data task. A later literal dash row survives. A valid row followed by an inherited method name as status must raise the line-3 error. |
| `fix/savant-office-scope-1219` | F07, F06 | `apps/desktop/src/main/composition/bridges/views-chat.ts`, `views-embedded-tools.ts`, `views-embedded-tools.test.ts` | 280 | Open A on a snapshot and read A. Switch live scope to B and read B. End or cancel without a final lookup and verify zero retained overrides. |
| `fix/savant-modal-tab-1219` | F08 | `apps/desktop/src/renderer/components/workspace-overlay-focus.ts`, `apps/desktop/src/renderer/App.tsx`, `workspace-overlay-focus.test.ts` | 230 | Use browser keyboard input at each end of a preview. Require wrap in both directions, respect a consumed Tab and restore normal navigation on close. |
| `fix/savant-drop-feedback-1219` | F09 | `apps/desktop/src/renderer/components/FileDrop.tsx`, `FileDrop.test.tsx`, `features/documents/src/react/ports.ts`, `features/library-media/src/react/LibraryPage.tsx` | 240 | Simulate a failed directory read and require visible coded feedback or native-only delivery without traversal. Verify recovery on the next file and no delivery while disabled. |
| `fix/savant-storage-tests-1219` | T02, T03 | `packages/memory/test/sqlite.test.ts`, `packages/mcp-oauth/test/sqlite.test.ts`, `features/learning/src/adapters/service.test.ts` | 230 | Assert opaque storage and one call per operation. Missing calls must fail. Verify every allocated connection closes after success and forced assertion failure. |
