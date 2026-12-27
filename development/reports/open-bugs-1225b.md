# Open bug follow-up

The branch `fix/open-bugs-1225b` starts at `1a69fffb`. The requested base branch was open when this branch was created and was merged into `main` during the work.

## 1. First Chat reply

**Cause of the CI timeout undetermined.** On the base, [ChatPanel](../../features/chat/src/react/ChatPanel.tsx#L318-L338) binds the transport to the active conversation and mounts the composer only after both a saved engine choice and a conversation exist. [AssistantPane](../../features/chat/src/react/ChatPanel.tsx#L189-L197) disables submission while chats or inventory load. The inventory hook discards the initial list reply if an inventory event already supplied an update. No first-open race was confirmed along that path.

The [stop-and-send fixture](../tool-coverage/chat-stop-cards.test.mjs#L28-L71) captures the composer, engine-picker readiness, selected conversation, notices and rendered messages at each Enter and at failure. It prints the evidence and writes JSON alongside the screenshot. The 20-second waits and the opening-to-send sequence are unchanged. All three tests in the file passed against the built web host and synthetic CLI. The stop-and-send test took 17.4 seconds. A recurrence in CI can now show whether Enter reached a ready composer, whether the user message appeared, and whether the run produced any response.

## 2. Main-process stalls

The main composition imports the sheet adapter through workspace library setup and the shared view/editor bindings. That path loaded ExcelJS via the XLSX codec, including in a session that never opened an XLSX file. The document adapter barrel also loaded the PowerPoint writer before the user exported a deck. XLSX operations now load ExcelJS when they need a workbook, and PowerPoint export loads the Jini renderer when it needs the writer.

Three fresh Node imports of the compiled main composition produced a median of 4.16 s before and 3.24 s after in this environment. The CommonJS cache fell from 1,330 modules to 776, with ExcelJS entries falling from 156 to zero. These are module import measurements. Packaged Electron startup, the first operation after each deferred load, and watchdog timing require a running desktop build.

**Already done on the base.** [createDom](../../features/views-design/src/adapters/views/embedded-documents.ts#L13-L19) loads jsdom at the first DOM operation. The main composition import had zero jsdom entries on both revisions, and the existing test confirmed that Markdown export also leaves jsdom unloaded. The remaining startup graph still includes the Univer grid dependencies.

### Design note for workbook edits

Move decode, mutation, formula calculation and encoding into a bounded workbook worker. Send the stored revision and patch to the worker and return the replacement workbook with its calculated values. Keep persistence and undo in the host. Before committing, recheck the expected revision in a short transaction, including after worker delays or cancellation. A stale or failed worker result leaves the stored workbook unchanged. Preserve whole-workbook dependencies, grid layout and formula caches with cross-sheet and format round-trip fixtures. Measure the cost of reading and writing the encoded snapshot as well as worker transfer overhead before considering row-level storage.

## 3. Plugin credential declarations

**Gmail already fixed. Other historical incidents could not be attributed.** The current app parser rejected exactly one of the 33 tracked manifests at the historical report revision. Gmail's client secret card lacked `keyHint`. The base [Gmail manifest](../../plugins/agent/gmail/plugin.json#L67-L73) includes it, and all 32 tracked manifests on the base parsed. A fresh eval host with an isolated home, no available OS keychain and no model ran two API key listings across 51 installed packages. Both returned successfully and recorded zero `vault.read-plugin-credentials` incidents.

The [declaration reader](../../features/extensions/src/adapters/plugins/credential-declarations.ts#L24-L30) reads the installed manifest and parses its declarations. Key storage is outside this path. The original per-package warning or a copy of the original installed bundles is needed to identify the other historical failures.

## 4. Evaluation failure grouping

[The base already checked](../../evals/lib/turn-approval.mjs#L204-L217) that a required approval decision was persisted before grading downstream effects. Trace analysis still grouped missing records without checking whether their dependent command received approval.

The four record checks in the saved approval detour now declare their command dependency. Trace analysis uses the matching command attempt and the check's time scope. A pending attempt is reported as unanswered and an expired attempt as expired. Older ambiguous refusals with no recorded decision retain that uncertainty. A recorded decline by itself does not enter the unanswered group. The model-free unit tests passed, and replaying the saved trace evidence classified all four linked checks in the approval group. A real eval must establish whether the harness now answers those cards and the requested records persist.

## 5. Chat review notices

**Already done on the base.** [ChatMemoryReceipt](../../apps/desktop/src/renderer/composition/chat-memory-receipt.tsx#L63-L77) suppresses pending save notices. The [Dashboard rows](../../apps/desktop/src/main/composition/bridges/admin-dashboard.ts#L63-L77) use the proposed memory text or skill name and link to the entry in Learning. [Learning](../../features/learning/src/react/LearningDetail.tsx#L63-L71) offers Accept and Discard through the existing `learning.decide` command. Six focused Dashboard, receipt and Learning-link tests passed. A live learning run is still needed to observe two new pending items arrive in one turn.

## 6. Plugin details dialogs

The desktop provider cast a partial object to `AdminKit`. Jini's shared confirmation invokes `useConfirmController`, `useNativeDialog` and `useFocusTrap`. The [desktop provider](../../apps/desktop/src/renderer/composition/admin-presentation.tsx#L43-L73) now binds the package implementations and checks the object with `satisfies AdminKit`. The published contract describes the entire admin kit. It does not expose a narrower contract listing the ports used by the package-files viewer. The adapter names the unused top-level capabilities and current component and hook slots explicitly so additions to that contract are checked. A source search found no second partial `AdminKit` cast.

The installed package only mounts the shared discard dialog when its caller supplies `unsavedChanges` and the user closes the viewer. The [inspector](../../features/extensions/src/react/PackageInspector.tsx#L38-L58) now passes the dirty state from the notes draft, which lives above the tabs. The installed shell already handles Escape for stacked dialogs. The inspector now lets the shared dialog finish closing after Discard.

Opening the details screens alone passed on the base here. A direct shared-dialog probe reproduced the missing-hook crash. The final regression test opens each real details screen inside the workspace provider, edits a note and clicks Close. It verifies that Keep editing preserves the draft across tabs and Discard closes the viewer. It failed before the draft was wired into the inspector and passed with the complete path in place. A packaged desktop run can verify native modal focus and Escape handling.

Jini check — existing XLSX workflow and Jini PowerPoint writer load on demand. The admin provider uses `@jini-ai/ui-kit/react`, `@jini-ai/ui-kit/react/native` and `@jini-ai/ui/panel-kit`. JINI GAP — publish the required kit slots for the package-files viewer or a scoped binding.

## Commands and results

- `pnpm install --frozen-lockfile` succeeded with the pinned pnpm. TypeScript build output for local checks was emitted with `tsrs --noCheck`. Vite built the renderer and the bundled agent plugin script completed.
- `pnpm run check:quick` passed before each code push. It ran Oxlint, tsrs and the changed-file guards. The initial attempt needed the workspace declaration outputs before tsrs could resolve internal packages.
- `node --test development/tool-coverage/chat-stop-cards.test.mjs` passed 3 tests. The bundled Chromium download returned HTTP 403, and the fixture used its installed Chromium fallback.
- Focused `node --test` runs passed 5 PowerPoint and lazy DOM tests, 6 Dashboard and Learning tests, the plugin details test covering both screens and 2 trace grouping tests. A separate CSV/XLSX round-trip confirmed ExcelJS stayed unloaded through CSV operations and loaded for XLSX.
- `DIFM_GUARD_BASE=$(git rev-parse 1a69fff) node development/scripts/check-guards.mjs` passed the full guard run, including error-copy and comment checks.
- A manifest audit and an isolated eval-host API key listing ran without a model. No full suite or real model evaluation ran.
