# Wave 2 · C1 cycle cut

Started at `ed618b3e0617468524d775e9ef12ef6260660fcb` on `codex/rf-c1`. Guards used the brief's trusted base `70849242abdab034cac7a2bdf31d80267305fba7`. C2 and C3 were excluded.

| Commit | Cut and wiring | Main cycle edges removed | Gates | Guard fixtures | Tests | General / R1d / storage |
| --- | --- | ---: | --- | --- | --- | --- |
| `ed618b3e` | Starting measurement | — | Pass | Pass | 59/59 | 266 / 251 / 108 |
| `e2843b39` | C1.1–C1.3, C1.5–C1.6. Neutral approval, caller and file grants | 37 | Pass | Pass | 59/59 | 229 / 251 / 108 |
| `a333efbf` | C1.4, C1.7–C1.8. Task planning, lifecycle and invocation ports. Browser/plugin grant snapshots and registry contribution ports. Activity observation at composition | 0 additional, 0 remain | Pass | Pass | 59/59 | 229 / 251 / 108 |

Each implementation row ran `DIFM_GUARD_BASE=70849242 pnpm run gates`, `pnpm run guards:fixtures` and `pnpm test` before commit. The first guard run identified 37 retired working allowance rows as stale. The patch deletes those exact rows and keeps the trusted baselines, ceilings and row identities for all remaining findings. No baseline was recaptured.

## Cycle proof

- The full guard graph at the requested commit had 37 type-involving participation edges across 16 main modules and no main runtime-cycle edges. Appendix B's earlier measurement listed 44 edges across 18 modules. The landed phone scope already used `@difm/contracts`; the landed task adapter no longer had back-edges to the chat host or turn policy. This patch preserves those cuts through explicit ports rather than reintroducing them.
- The normalized full graph scan reports 0 main runtime and 0 main type-involving cycle edges. The two runtime and two type-involving edges remaining in the repository are the same editor-package edges as at the start. C2 had no finding at the requested revision.
- The all-source dependency-cruiser run with `tsPreCompilationDeps: true`, `@difm/source` resolution and its `no-circular` validation changed from 23 to 2 violations. Both remaining violations are in the editor package. It scanned 2,044 modules before and 2,049 after.
- No production workspace manifest cycles or cross-package cycle edges. No package manifest, workspace declaration or lockfile changed. All 13 frozen canvas paths are byte-identical to `6df26648`. No editor files changed.

## Behavior proof

The approval relay retains the daemon run ID, proposal and original signal, and retains the existing phone → turn card → chat relay → queued fallback order. The command catalog and aliases, the scoped MCP predicates and the registry registration order were not changed. Chat takes the pure command IDs and phone scope directly from `@difm/contracts`. Tasks owns the plan behind `TaskTurnPlanner`, and the composition bridge reads the lazy cancel function and projects invocation state without importing Chat in Tasks. The Activity binders still share the same run identity and append wrapper, and Task runs still use that lifecycle and event log.

Parity reported 695 routes and IPC actions with 0 classification errors. Transport verified 51 command aliases and 23 Library action aliases across both transports. The desktop suite covers AG-UI approval continuation, stop, stream failure and reply persistence. Tool coverage exercised the live synthetic registry, scoped files and plugins, task review correlation, browser review refusal and Activity undo. `DIFM_GUARD_BASE=70849242 xvfb-run -a pnpm run tool-coverage` passed on the branch with 424 of 424 executable tools covered, 149 unavailable, 0 grandfathered and 0 failures (573 catalog entries). Earlier disposable-worktree runs hit a SQLite lock on the Sheets fixture's direct seed write. The standard run on the branch passed without the temporary diagnostic wait, and no fixture or coverage policy changes were committed.

### Deterministic run trace

Used the existing tool-coverage browser fixture with its synthetic Claude engine, a fresh profile and one `get` for `task.list`. Captured the SQLite event log in cursor order, message rows in insertion order, and AG-UI events from the same run. Below are the event names with volatile IDs and timestamps omitted. The recorded before and after rows matched exactly. A separate final replay coalesced two redacted stdout chunks, but kept the same agent events, message rows and AG-UI sequence.

SQLite run event log

```text
start → agent:status → stdout → agent:status → agent:tool_use
  → agent:tool_result → stdout → agent:status → agent:status → agent:text_delta
  → stdout → agent:usage → end
```

SQLite chat messages

```text
user → assistant
```

AG-UI stream

```text
RUN_STARTED → STATE_SNAPSHOT → STEP_STARTED → CUSTOM:difm.status → CUSTOM:difm.status
  → TOOL_CALL_START → TOOL_CALL_ARGS → TOOL_CALL_END → STEP_FINISHED → STEP_STARTED
  → TOOL_CALL_RESULT → CUSTOM:difm.status → CUSTOM:difm.status → STEP_FINISHED → TEXT_MESSAGE_START
  → TEXT_MESSAGE_CONTENT → CUSTOM:difm.usage → TEXT_MESSAGE_END → STATE_DELTA → RUN_FINISHED
```

The desktop IPC test also now asserts the interleaving directly. User-message persistence precedes the assistant stream, and assistant-message persistence precedes `TEXT_MESSAGE_END`, `STATE_DELTA` and `RUN_FINISHED`. The same interleaving was recorded at `ed618b3e` before the refactor.

## Left out

One separate demo-claim advisory remains for shared-tab inspection. The job excludes demo-script execution, so no new demo evidence was collected.

Only C2/C3-owned editor work and checks requiring a real provider or owner profile were left out. No Jini edits were needed. No demo-script cases, AI evals, journeys, headed runs or macOS checks were run.
