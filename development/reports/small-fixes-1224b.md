# Small fixes 1224b

All four parts were still true on `main` at 7faf0944.

## 1. Stopped commands recorded as failures
- Wrong: the command run hook dropped the caller's signal, so an abort became an incident with an error ID.
- Fix: the signal reaches Jini's `runOperation`; an abort is answered with the existing `DIFM_CANCELLED` refusal (no incident, no ID). A shared once-per-turn run aborts only when every caller has left (no shipped command uses the flag yet).
- Also fixed: a late caller of an abandoned shared run that had begun would have retried without end.
- Callers, for a cancelled result: `DispatchedFailure` is never thrown for it. MCP `dispatchRefusal` returns `{ok:false, code:'DIFM_CANCELLED'}` (a stopped tool run is still reported `cancelled` by the executor). HTTP host `sendFailure` answers 409 without an error ID if the socket is open; upgrade destroys the socket. Audio `isCloseCancellation` returns `audioCancelled`. The reporter's `describe` passes it through. External MCP IPC, computer-use banner and the assistant bridge dispatch without a signal, so never receive one from their own call.
- Test: `dispatcher-cancel.test.ts`. Not checked: the assistant HTTP bridge operation and Jini's bridge still dispatch without a signal (unchanged).

## 2. Page visits in "changes only"
- Wrong: every `local-reversible` command was recorded as a write.
- Fix: one list, `main/commands/view-only-commands.ts`, records view moves as reads. Risk, approval and policy are unchanged. No command had a declared fact for this.
- Kept as changes because they store or stop something: `files.open` (saves an open tab), `doc.open`, `sheet.open` (last-opened time), `files.view`, `calendar.visibility`, `examples.show`, `notification.open`, `assistant.close`, `assistant.toggle`, `tab.navigate` (the site may act on a visit). Owner may want `files.open` moved.
- Stored rows need no migration: earlier visits keep `write` and stay in "changes only".
- Test: `view-only-activity.test.ts`. Not checked: the list on screen.

## 3. Crash record without a cause
- Fix: optional closed cause (`TypeError`, `RangeError`, `ReferenceError`, `SyntaxError`, `ScreenFileNotLoaded`, `other`); anything else is refused. It shows in `diagnostics.errors.list`/`get`, the only place that shows incident facts. Old records read "Renderer crash".
- Test: `boundaries.test.tsx`, `render-crash-cause.test.ts`. Not checked: a real failed screen file in the built app.

## 4. Sidebar not following the page
- Fix: on a page change the list scrolls only as far as needed; no page scroll, no focus change, nothing during a section drag.
- Closed section: today only its heading shows, so the list stays put and the section stays closed.
- Test: `use-reveal-current.test.ts`, and `sidebar-drop.browser.mjs` (wide, collapsed, closed, drag; 10/10; run by hand, CI does not run it). Not checked: the Electron window.

## Commands on 2180359a (Node 24; installed Chromium mapped to the expected build name in a scratch folder)
| Command | Exit | Counts |
|---|---|---|
| `pnpm run gates` | 0 | 11 workspaces conform |
| `pnpm run guards` | 0 | 34 findings in scope, no debt growth |
| `pnpm run guards:fixtures` | 0 | fixtures confirmed |
| `pnpm run features:check` | 0 | 11 workspaces |
| `pnpm test` | 0 | 1739 passed, 0 failed |
| `pnpm run tool-coverage` | 0 | 177 passed; 527 of 527 executable tools covered |

AI chat tests were not run.
