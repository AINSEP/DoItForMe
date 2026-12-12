# AI tool checks

Checked against `origin/main` at `ad007690` with the synthetic desktop fixture and a disposable profile.

- In a fresh turn, `doc.open` followed by `doc.read {}` returned the expected ID and text.
- A single `task.create` accepted high priority. A title query returned the task and a total of one. Priority already lives in task fields, so no migration was needed.
- After settling, the browser made zero display reads in a three-second idle sample. The sidebar already memoizes its error callback.
- The installed Jini MCP 0.7.12 declarations expose `listUnavailableTools()`. The rebuilt fixture returned an empty list. Tool coverage writes `tool-gaps.json` and checks it before behavior tests. Run `pnpm run tools:unavailable` to recheck the saved report.
- The playbook fixture check passed. Scenario tool claims and first-call targets matched the 597-entry synthetic catalog. Saved-view queries and setup calls use separate APIs.
- Targeted startup, scenario, gate and changed-file guard tests passed, as did `pnpm run check:quick`. The quick boundary check follows direct imports. CI retains the full dependency graph.

The browser fixture used the system Chromium fallback. No real engine, eval run, full test suite, full gates, or packaged desktop check was run. The startup warning was tested with synthetic unavailable metadata, without forcing a broken tool into the running app.

## Rebase verification

The merged chat changes introduced an example for `chat.retryApproval`. The merged usage-note test caught its missing guidance. The signing merge now supplies the expired-card instructions. The rebased catalog retains all 251 distinct command IDs from both branches and keeps choice registration inside the audit wrapper before taking the startup snapshot.

The web build, 16 targeted unit tests, playbook check and quick checks passed. The rebuilt 600-entry catalog included the choice tool and matched the scenario references. The unavailable list was empty. The command conformance test reported no invalid usage notes, invalid examples or quarantined commands in either scope.
