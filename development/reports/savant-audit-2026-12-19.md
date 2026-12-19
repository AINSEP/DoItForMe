# Savant audit · 2026-12-19

The two merged changes have no verified defect on the audited main revision. The highest priority on the open heads is to protect diagnostic output (#58) and bound remote catalog processing (#69). The approval work overlaps. Apply the shared fixes once.

## Verdicts

| PR | Reviewed commit | Verdict | Reason |
|---|---|---|---|
| #93 | 7fb63d7c | KEEP | Sidebar imports resolve and the dialog and switch adapters match the current consumers. |
| #94 | 7fb63d7c | KEEP | Subsequent bumps replaced the original pins. The current trace import, declaration and installed provider agree on 0.7.31. |
| #58 | 09859ea5 | FIX | The new grading and preflight checks help, but reporting can expose sensitive text and misgrade evidence. |
| #60 | 600109e8 | FIX | The grant change correctly re-prompts after denial. Its new unit tests miss the normal CI run. |
| #61 | 5d0ad8fc | FIX | Concurrent chat runs still compete for a single external confirmation slot. |
| #62 | 1d2662d9 | FIX | A fresh retry can be reported as expired and the deadline test misses that boundary. |
| #63 | ccb90bb5 | FIX | A root folder can silently win an ambiguous name lookup. |
| #64 | ded69cc0 | KEEP | The renderer tests exercise the real components and check translated controls. |
| #65 | c1612923 | FIX | The new suites need CI discovery, deterministic cleanup and a stronger vault assertion. |
| #66 | b2a3a511 | FIX | The injected hook reaches the viewer, but the regression test is outside the default suite. |
| #67 | 8f2d7d3c | KEEP | Discovery includes feature and package tests and propagates child failures. |
| #68 | 05ed9589 | FIX | The JSONC reader loses valid provider data on carriage-return line endings. |
| #69 | 41079910 | FIX | Large catalogs now reach quadratic processing without a practical bound. |
| #70 | b19893ee | KEEP | Signed copies use the existing same-chat check, with positive and cross-chat tests. |
| #71 | 113ec308 | FIX | Markdown parsing loses content and row diagnostics can point at the wrong line. |
| #72 | afc08a24 | FIX | The document override outlives runs and can supersede newer navigation. |
| #92 | f5144391 | FIX | Tab escaped the preview in Chromium and drop failures disappear. |

## Evidence and limits

Read all 17 GitHub diffs with `gh pr diff`. Checked the two merged file sets against `origin/main` at `7fb63d7c` and the others at the individual GitHub pull refs above. Locations below are relative to those revisions. KEEP means no verified finding in scope. A historical FIX does not recommend restoring retired functionality.

Checked installed `@jini-ai` package READMEs and searched for CAPABILITIES.md (none found in the installed package trees). No independent duplicate implementation was verified. The installed UI README documents sortable navigation and file transfer. The core README documents redaction. For version-sensitive behavior I also inspected the published chat 0.7.16 and UI 0.7.12 implementations pinned on the respective heads.

Cloud ran the #58 compatibility and preflight unit suites from Git blobs in memory (20 and 4 passed), targeted negative probes, module resolution checks and ESLint 10.8 classic complexity with the TypeScript parser. The keyboard probe used the #92 handlers and pinned hook with immediate effect registration in an isolated Chromium page. No live engine, account, full application build or full suite was used. The frozen dependency install linked packages but pnpm rejected recent releases under its minimum release age policy. That later dependency state is excluded from the #94 findings.

## Verified findings

### Evaluation and diagnostics

- **E01 · P1 · #58** — `evals/run.mjs:85,646,820–821`, `evals/lib/outcome.mjs:64–65`, `evals/lib/report.mjs:120,123,159`. The new report carries arbitrary page exception text and global failures into Markdown and JSON. A page error containing a credential-bearing URL followed by a turn timeout copies the URL into the failure reason. A startup error also goes straight to the console and global report. Truncation leaves short values intact. Map exceptions to safe, coded descriptions before logging or persistence, use Jini redaction and omit arbitrary payloads from public fields.
- **E02 · P2 · #58** — `evals/lib/outcome.mjs:31–33`, `evals/run.mjs:639,667,821`. A thrown string has no message to call replace on. The fallback serializer itself threw TypeError for a BigInt in a direct probe and also fails on cyclic values. Normalize unknown throws once with a nonthrowing, redacted fallback and use it in both catch paths.
- **E03 · P2 · #58** — `evals/lib/compatibility.mjs:174–178`. An async assertion resolving to false produced pass because its Promise is truthy. The helper currently has test callers only. Require a boolean result and reject unsupported return types with a code, or await the assertion throughout the API.
- **E04 · P2 · #58** — `evals/lib/drop-files.mjs:41–49`, `evals/lib/preflight.mjs:21–24`, `evals/run.mjs:361–362`. With two same-name seeds, missing returned IDs and only one new matching item, both lookups select it. Deduplication then leaves just one expectation and the first specification supplies both sets of tags. Consume each new ID once, match specifications by index and reject a missing second item.
- **E05 · P3 · #58** — `evals/run.mjs:80–87,422,691`. Every error on a reused page stays in one array. Advancing the start index retains all earlier strings while the page is live. A repeating page fault grows memory throughout a shared-data run. Keep bounded per-case samples and a count, resetting on case changes.
- **E06 · P3 · #58** — `evals/lib/outcome.mjs:17–24`, `evals/lib/server.mjs:63,70`, `evals/lib/drive.mjs:250`, `evals/lib/compatibility.mjs:176`. A failed preflight, failed host spawn, unresponsive control or missing assertion yields text without a stable error code. An optional upstream code in a string cannot identify these cases reliably. Give each failure a domain code, specific safe text and a separate cause, and carry the code through grading.

### Approval and test coverage

- **A01 · P2 · #61** — `features/chat/src/adapters/chat-session.ts:119,203–208`, `features/chat/src/adapters/chat-ag-ui-approvals.ts:14,45,59–61`. Two external threads can run at once. While A has a parked approval, B's park returns undefined at the global limit of one and B resolves false without an interrupt. Both also share the owner scope. Use an owner-and-thread scope, a bounded concurrent registry and an explicit capacity error.
- **A02 · P3 · #61 and #62** — `features/chat/src/adapters/chat-approval-cards.ts:161,232,254,300,323` on both heads and `features/chat/src/adapters/chat-session.ts:109` on #61. Asking twice in the same thread, answering an expired exchange or starting a second reply throws an ordinary Error. Callers cannot distinguish busy from stale by code. Preserve the specific translated explanations and expose separate stable codes.
- **A03 · P2 · #62** — `features/extensions/src/adapters/external-mcp-confirmation.ts:45,51–58,63–65`, `features/chat/src/adapters/chat-approval-cards.ts:148–151`. The original 90-second timer still classifies the entire chat interaction. After expiry, choose Run again and decline the fresh card. The operation correctly stops but the final event says expired because the original timer has fired. Use the active card's decision and reserve the window deadline for native review.
- **A04 · P3 · #62** — `features/extensions/src/adapters/external-mcp-confirmation.test.ts:28–46`. Removing the timeout and composing only the parent into a new signal still satisfies the identity and parent-abort assertions. Test expiry independently with an un-aborted parent, then test cancellation separately.
- **T01 · P3 · #60, #61, #62, #63, #65, #66, #69** — `package.json:19–20` and `apps/desktop/package.json:18` on each head. Normal pnpm test selects explicit regressions, four goal files and desktop tests. A failing assertion in any example below goes unseen by this command. Reuse #67 discovery once and preserve current layout tests. This is a shared integration gap in the new coverage.

| PR | Example excluded assertion suite |
|---|---|
| #60 | `features/chat/src/adapters/chat-approval-grants.test.ts:10` |
| #61, #62 | `features/chat/src/adapters/chat-choice.test.ts:61` |
| #63 | `features/library-media/src/tools/files.test.ts:37` |
| #65 | `features/learning/src/adapters/service.test.ts:43` |
| #66 | `features/library-media/src/testing/ViewerPage.test.tsx:58` |
| #69 | `features/extensions/src/adapters/external-mcp.test.ts:36` |

- **T02 · P3 · #65** — `packages/mcp-oauth/test/sqlite.test.ts:19–24,34–40`. The test claiming sealing returns plaintext in its fake envelope and checks only a round trip. A vault storing raw credentials and reading them back without invoking either port passes this case. Use an opaque fake envelope, check the port calls and associated data, and inspect the stored row for plaintext.
- **T03 · P3 · #65** — `features/learning/src/adapters/service.test.ts:10`, `packages/mcp-oauth/test/sqlite.test.ts:14`, `packages/memory/test/sqlite.test.ts:14,75`. Each setup opens an in-memory database with no explicit close. Repeating tests in one process leaves native databases open until collection or exit, including on assertion failure. Register test teardown immediately after allocation.

### Files, providers and workspace state

- **F01 · P2 · #63** — `features/library-media/src/tools/files.ts:69–73,144`. An exact root path wins before the uniqueness check. With Reports and Team/Reports, bare Reports silently selects the root. Conversely /Reports can resolve to Team/Reports when the root is absent because slash removal erases the explicit path. Detect path syntax before normalization and compare bare names across all parents.
- **F02 · P2 · #68** — `features/chat/src/adapters/desktop-agent-runtime.ts:91,96,119,132`. The line-comment pattern stops only at LF. A valid JSONC comment followed by a lone carriage return and a provider object consumed the rest of the document in the probe, causing the reader to discard the file. Use a JSONC parser or handle CR and LF independently in any retained reader.
- **F03 · P1 · #69** — `features/extensions/src/adapters/external-mcp-connection.ts:8`, `features/extensions/src/adapters/external-mcp.ts:23–28,71`, `plugins/agent/ainsep/catalog.mts:30,49`. Remote tool counts now control the effective limit. For 10,000 admitted unique tools the nested filter performs 100 million name comparisons synchronously. Full descriptions also cross into the displayed catalog. This can stall the host during discovery. Enforce count and aggregate byte budgets before admission, count names in one pass and return a coded limit error. Preserve support for the 300-tool fixture.
- **F04 · P2 · #71** — `features/tasks/src/adapters/tasks/tracker.ts:80–83`. A Markdown notes cell ending in an escaped pipe loses the pipe because the last character is stripped before unescaping. A single-column task titled `---` also disappeared in the probe because every divider-shaped row is skipped. Parse escaped delimiters and recognize only the header separator.
- **F05 · P2 · #71** — `features/tasks/src/adapters/tasks/tracker.ts:75–83,126,179,252`. Row numbers are rebuilt after removing lines. An unknown status on line 3 after a Markdown header and separator reports line 2. Blank CSV lines produce the same offset. Carry source positions through both parsers into preview and validation.
- **F06 · P2 · #72** — `apps/desktop/src/main/composition/bridges/views-chat.ts:22–27,40`, `apps/desktop/src/main/composition/bridges/views-embedded-tools.ts:48`. Each run that opens a document adds a map entry. Deletion requires another lookup after the scope disappears. Finish successive runs without further lookups and every ID remains. Bind the override to the run lifetime and release it on completion, cancellation and failure.
- **F07 · P2 · #72** — `apps/desktop/src/main/composition/bridges/views-chat.ts:16,27,45`, `apps/desktop/src/main/desktop-agent-turn-policy.ts:38–45`. After opening A, a later workspace navigation can set the active document to B or clear it. The cached A overrides either newer value on the next read. Use one authoritative workspace state or invalidate the override on later navigation.
- **F08 · P2 · #92** — `apps/desktop/src/renderer/components/workspace-overlay-focus.ts:24–35`. The tracker queues a microtask to clear the ref before the separate Jini listener reads it. In Chromium, pressing Tab on the final preview button focused the next outside button. Bind the trap to a mounted modal ref for its whole open lifetime and deactivate on close.
- **F09 · P2 · #92** — `apps/desktop/src/renderer/components/FileDrop.tsx:12–16,34–43`. UI 0.7.12 recursively expands directories and reports a filesystem read failure through dropReadError. The adapter ignores this field. Dropping an unreadable folder clears the highlight without delivering files or explaining why. Preserve native-file semantics or surface a coded read failure and clear it on retry.

### Cyclomatic complexity

Each row is a P3 finding. Running the classic ESLint complexity rule with maximum 10 on the indicated function fails at the stated score. The table groups related failures by fix. Counts include optional chains, logical operators and defaults. Only functions edited or added in scope are included. For existing functions the numbers measure the resulting body, not the increase.

| ID | PR | Location and failing score | Fix |
|---|---|---|---|
| C01 | #58 | `evals/lib/compatibility.mjs:38` policyAdmission 15, `:77` dispatchEvidence 31, `:132` classifyReceipt 24, `:181` turnRecord 21 | Separate policy, argument checks, provenance selection and status reduction. |
| C02 | #58 | `evals/lib/drive.mjs:167` waitTurn 78 | Extract polling, decision delivery and timeout handling. |
| C03 | #58 | `evals/lib/drop-files.mjs:24` dropFiles 28, `evals/run.mjs:336` seedLocalCalendar 13, `:374` casePreflight 16 | Separate seed lookup, live verification and host readiness. |
| C04 | #58 | `evals/lib/outcome.mjs:58` classifyError 11, `evals/lib/report.mjs:26` aggregation callback 13, `:81` diff 13 | Split classification and regression predicates from display formatting. |
| C05 | #58 | `evals/run.mjs:226` openApp 13, `:638` failed 33 | Extract page setup and independent evidence collectors. |
| C06 | #58 | `evals/run.mjs:407` runOne 99, `:553` beforeTurn 15 | Divide setup, turn handlers and capture into separate operations. |
| C07 | #65 | `packages/editor/test/word-extensions.test.ts:17` paragraph callback 21, `:30` page callback 12 | Require the attributes once and split cases by property without losing assertions. |

## Sol fix jobs

Budgets cover additions plus deletions including tests. File names within a row use the directories of the corresponding findings unless a path is given. For every C finding require ESLint classic complexity at most 10 on each listed function and extracted helper. Run each acceptance case against the cited head first. Keep the historical provider work separate from current engine support.

| Branch | Budget | IDs | Files | Acceptance tests |
|---|---:|---|---|---|
| `fix/savant-safe-reports-1219` | 270 | E01, E02, E06 | evals/run.mjs, evals/lib/{failure,outcome,server,drive,compatibility,report,outcome.test}.mjs | Inject a synthetic credential marker into page and startup errors. Assert absence in console, JSON and Markdown. Throw a string, BigInt and cycle. Require a graded result and stable domain codes for all four E06 cases. |
| `fix/savant-evidence-1219` | 490 | E03, C01 | evals/lib/{compatibility,compatibility.test}.mjs | Async false must never pass. Check missing assertion code, duplicate model flags and competing trusted receipts alongside C01. |
| `fix/savant-fixtures-1219` | 410 | E04, C03 | evals/run.mjs, evals/lib/{drop-files,preflight,preflight.test}.mjs | Two identical names and one new ID must fail. Two IDs must receive their own tags. Check redirect and missing calendar row plus C03. |
| `fix/savant-page-errors-1219` | 350 | E05, C05 | evals/run.mjs, evals/lib/{outcome,outcome.test}.mjs | Emit 10,000 page faults on one page. Retain a bounded sample, the exact count and zero old faults in the next case. Check C05. |
| `fix/savant-turn-wait-1219` | 480 | C02 | evals/lib/{drive,drive.test}.mjs | Enforce C02 and simulate a click timeout with and without a recorded receipt. Never deliver the same approval twice. |
| `fix/savant-grades-1219` | 250 | C04 | evals/lib/{outcome,report,outcome.test}.mjs | Enforce C04. Exercise mixed pass, fail and infrastructure attempts with the correct behavior denominator. |
| `fix/savant-case-phases-1219` | 580 | C06 | evals/run.mjs, evals/lib/{case-phases,case-phases.test}.mjs | Enforce C06. Use synthetic ports to check setup failure, calendar-only step and capture failure after a failed checkpoint. |
| `fix/savant-approval-scope-1219` | 330 | A01, A02 | features/chat/src/adapters/{chat-session,chat-ag-ui-approvals,chat-approval-cards,chat-session.test,chat-owner-plan.test}.ts | Park two external threads, resolve in reverse order and verify independent results. Require distinct busy, capacity and stale codes on both card implementations. |
| `fix/savant-retry-1219` | 200 | A03, A04 | features/extensions/src/adapters/{external-mcp-confirmation,external-mcp-confirmation.test}.ts | Advance a controlled deadline, retry and decline. Expect declined. Let native review time out with its parent live. Expect expiry and cancellation even if the parent never aborts. |
| `fix/savant-test-discovery-1219` | 220 | T01 | package.json, development/scripts/{lib/test-suites,run-feature-tests,lib/test-suites.test}.mjs | Check discovery of each T01 example on its head. A failing feature fixture must make the ordinary test command exit nonzero. Keep layout and goals covered. |
| `fix/savant-storage-tests-1219` | 260 | T02, T03 | packages/{memory,mcp-oauth}/test/sqlite.test.ts, features/learning/src/adapters/service.test.ts | A plaintext bypass must fail the vault test. Count opened and closed databases after success and forced failure, requiring zero outstanding. |
| `fix/savant-editor-tests-1219` | 120 | C07 | packages/editor/test/word-extensions.test.ts | Enforce C07. Missing attributes and invalid indent clamping must still fail. |
| `fix/savant-folder-paths-1219` | 130 | F01 | features/library-media/src/tools/{files,files.test}.ts | Require ambiguity for Reports with root and nested matches. /Reports selects only the root and fails when absent. |
| `fix/savant-jsonc-1219` | 100 | F02 | features/chat/src/adapters/desktop-agent-runtime.ts, apps/desktop/src/main/desktop-agent-opencode-providers.test.ts | Parse the same synthetic provider after CR, LF and CRLF comments. Preserve comment markers inside strings. No engine invocation. |
| `fix/savant-catalog-budget-1219` | 380 | F03 | features/extensions/src/adapters/{external-mcp-connection,external-mcp,external-mcp.test}.ts, plugins/agent/ainsep/catalog.mts, apps/desktop/src/main/ainsep/catalog-approval.test.ts | Reject over-budget count and bytes before registration. Count name reads for linear duplicate filtering. Keep the 300-tool grant checks. |
| `fix/savant-tracker-rows-1219` | 260 | F04, F05 | features/tasks/src/adapters/tasks/tracker.ts, apps/desktop/src/main/tasks/todo-tracker-import.test.ts | Preserve a final escaped pipe and a divider-shaped title. Require physical line 3 for invalid status after a separator or blank CSV line. |
| `fix/savant-office-scope-1219` | 260 | F06, F07 | apps/desktop/src/main/composition/bridges/{views-chat,views-embedded-tools,views-embedded-tools.test}.ts, apps/desktop/src/main/desktop-agent-turn-policy.ts | End 1,000 runs without later reads and require zero retained overrides. Open A, navigate to B, then leave Office. Require B and then no active document. |
| `fix/savant-modal-focus-1219` | 210 | F08 | apps/desktop/src/renderer/components/{workspace-overlay-focus.ts,workspace-overlay-focus.test.ts}, apps/desktop/src/renderer/App.tsx | Use real keyboard events with an outside button. Check wrapping in both directions and focus restoration after close. |
| `fix/savant-drop-errors-1219` | 190 | F09 | apps/desktop/src/renderer/components/{FileDrop.tsx,FileDrop.test.ts}, features/documents/src/react/ports.ts, features/library-media/src/react/LibraryPage.tsx | Simulate a read failure. Require a visible coded refusal and no upload. A subsequent valid file must arrive exactly once and clear the error. |
