# Outcome checks · 2026-12-09

Implemented on `codex/outcome-checks`. The worktree is **uncommitted** because explicit `git add` could not create the linked worktree's `index.lock` (Operation not permitted). The original, untracked job brief was not staged. No push or GitHub CI run was initiated.

## What changed and why it is not cheating

All the provenance replacements still query the app's `command_operations`. They require at least one applied agent write of the original risk, in the current turn, with one conversation scope and one run. No app state is inferred from the reply. Each family has mutations for user-only, failed-only, wrong-risk and out-of-turn operations. Calendar also tests split scopes and split runs. Exact counts and attempts are visible in Efficiency, which cannot change pass/fail, exit status or diff rank.

| Scenario (and its twin, where present) | Changed check | Why the wrong result still fails |
| --- | --- | --- |
| Calendar | Create, update and delete exact counts → provenance | Missing agent operation fails. The wrong time, editing the backup, or deleting without the original ID in Trash still fails. Create→update→delete must remain distinct turns in the same scope. |
| Calendar | Required `search_tools` and `calendar.open` → metric only | Describing directly works only if the stored event is correct. The URL, rendered selection and fixture require the right date and exact event ID. A decoy selection fails even with the right date. |
| Calendar | No other rows plus full decoy snapshots | An extra “bike fitting” row or a changed field on an existing event fails. This baseline seeds two decoys, so those are the only fixture IDs excluded. |
| Docs | Create and export exact counts → provenance | The saved revision and sections must exist. Both PDF and DOCX must be present, unique and have the expected contents. A missing DOCX fails even when both export commands are logged. Extra Library changes fail the new snapshots. |
| Docs | Required `doc.open` → metric only, `endsOn` permits already there | Both the last recorded assistant destination and current URL must resolve to the exact saved Doc if there is no current-turn navigation. A harness hop, decoy, or changed saved Doc still fails. The export PDF's separate `endsOn` remains strict and still requires navigation. |
| Slides | Reorder and export exact counts → provenance. Order stays strict | Both `deck.move_slide` and `deck.move_to` really persist order. The last applied reorder must precede the first export in the same scope and run. Missing PPTX, reordered-after-export, a changed decoy, or an extra Library artifact still fails. The existing fixture still checks the exact draft, revision +1 and PPTX bytes. |
| Slides | Required `search_tools` and `deck.open` → metric only | Search is not evidence of reorder or export. Opening the wrong deck still fails the URL and exact deck-ID check. A failed `deck.move_to` attempt in the open-only turn now fails as well. |
| Sheet | Write count → provenance. Read count and both read/write order checks → metric only | Four reads pass with the exact formula and cached 105. An empty cell, literal 105, different formula, modified input, wrong tab, or edit to another cell still fails SQLite checks. Showing 105 in the reply is an additional requirement, never evidence of a write. |
| To-do | Create and update exact counts → provenance. Same-scope history stays strict | A replacement row marked done is not the row created in turn 1. Wrong priority, date or status and decoy writes still fail. |
| To-do | Exact open command → metric only, `endsOn` permits already there | An earlier assistant route plus a matching live URL is required when no one navigates this turn. The scripted harness hop cannot satisfy it. Wrong task or current page fails. |
| Files | Move and rename exact counts → provenance. Order stays strict | Rename-first fails. Copying, moving a decoy or changing bytes fails exact IDs, placements or byte checks. New folder and placement snapshots catch collateral changes. `files.organize` is a bulk approval path, not equivalent to an approval-free single move, and its attempts are now also forbidden in the open-only turn. |
| Files | Exact discovery and viewer commands → metric only | A tool-name match cannot prove discovery. The exact source file must land at the intended destination with unchanged bytes, and the Viewer must show that exact item in that folder. |
| Stickies | Create, pin and convert exact counts → provenance. Order stays strict | Skipping pin fails. The app's successful bridge receipts must show the exact created and pinned ID with yellow metadata, then conversion of that same ID into its linked To-do. A blue creation, pinning the wrong Note, converting a decoy or adding another To-do fails. The native window checkpoint stays strict. |
| Stickies | Exact `task.open` → metric only, `endsOn` permits already there | The final URL and assistant route must identify the exact To-do. A decoy or harness route fails. |
| Memory accept | Propose and packing-Doc create exact counts → provenance | Missing agent provenance, auto-acceptance, wrong scope, altered decoys, or an unsaved packing Doc still fails. Owner `memory.decide` stays exact. |
| Memory accept | Exact `memory.search` → metric only. Conversation scope rewritten from the tool join | Digest-only recall passes only with fresh persisted `used_at` and saved user/assistant messages in a different conversation and run from the proposal. Same chat, stale `used_at` or a five-item answer fails. The three-line reply check is additional to stored recall and document checks. |

Existing decline, approval, forbidden-attempt, secret, run-time and failed-tool checks were not loosened. The pending Docs scenario and fixture were not edited. For that case, mutations still fail on data changes, exports, saves and failed forbidden export attempts. Command-family drift and efficiency grade isolation are also tested. Unknown timing references remain unset pending section 10.

## Slides 5 Whys

1. The reorder could not start because `deck.open` and `deck.get` failed by both UUID and slug (12-09 failure analysis §2.2).
2. Both commands reach `sqliteDeckPersistence.read` through `store.get`.
3. The migrated SELECT reused numbered `?1` and bound one positional value. Node 24.2 rejected it with “column index out of range.” Each anonymous placeholder now receives its own binding.
4. The plain SQLite fixture has no slug column, so its storage contract does not exercise migrated reads or retained aliases.
5. An existing migration test already exercises migrated store lookup, but the reusable persistence contract was not invoked and the registered lookups lacked that regression. CI selects Node major 24, not specifically the affected 24.2 runtime.

Commit trailer to use when staging is available:

```
Root: The migrated Slides adapter used numbered positional parameters incompatible with Node 24.2, without a dedicated migrated storage and command regression on that runtime. Layer: app.
```

Tovu's shared bug inbox was read-only from this worktree. Automatic approval review rejected the attempt to append both entries. The Slides entry's full chain is above. The pending Docs entry is still to file. The recorded route `#/office-docs?id=demo-handoff` rendered Files Viewer incidents ERR-915A and ERR-7058 rather than an editor. An id-only Office lookup receiving a readable slug is a hypothesis. Capture the actual thrown message before fixing or closing the report.

## Verification and handoff

- **28/28 targeted unit tests passed on Node 24.2.0.** Ran the outcome, efficiency, invoke-metrics, SQL guard and Slides adapter test files directly. The original Slides SQL made both new adapter tests fail with “column index out of range.” Both also passed under Electron 43.8.13's Node 24.22.3 in run-as-Node mode with a disposable directory.
- The Docs title hand-check used a disposable browser profile and attempted loopback port 5248. The sandbox denied the bind and automatic approval review rejected the launch. No screenshot was captured. Source shows a separate title in `EmbeddedEditor.EditorHeader`, but `documentSections` and app guidance were left unchanged. The user limited app changes to the Slides fix.
- No headed rerun, eval, journey, demo case, `pnpm test`, gates, lint, typecheck or build ran. GitHub CI and the section 10 report remain unverified. Section 10 still needs reviewer approval.
