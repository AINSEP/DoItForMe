# AI evals 2026-12-03 (case tier)

Run started 2026-12-03T14:09:05.570Z. Options: `--case zzchk-heat-main,zzchk-heat-dock,zzchk-thin-main,zzchk-thin-dock --port 5247 --data-root /Users/la/Programming/DoItForMe-research-check/.difm-test/evals2`. Artifacts (screenshots, logs, data dir): `~/Programming/DoItForMe-research-check/.difm-test/evals2/run-2026-12-03T14-09-05`.

**8 case/engine pairs: 0 pass, 8 fail, 0 flaky, 0 skipped.**

| Case | Page | Engine | Result | Pass rate | Time (s, median) | Failed tools | Known 404 | Approvals | Notes |
|---|---|---|---|---|---|---|---|---|---|
| zzchk-heat-main | Docs | claude | FAIL | 0/1 | 0 | 0 | 0 | 0 | locator.click: Timeout 30000ms exceeded. Call log: [2m - waiting for locator('section.difm-chat[data-view=page]').locator('textarea.jini-composer-input')[22m |
| zzchk-heat-main | Docs | codex | FAIL | 0/1 | 0 | 0 | 0 | 0 | locator.click: Timeout 30000ms exceeded. Call log: [2m - waiting for locator('section.difm-chat[data-view=page]').locator('textarea.jini-composer-input')[22m |
| zzchk-heat-dock | Docs | claude | FAIL | 0/1 | 126.7 | 2 | 0 | 1 | office: 0 match; office: Document: Heat Pumps vs Gas Furnaces in Cold Climates / failed-tools: 2 failed (app 2, engine 2): mcp__jini__search_tools (failed), web.fetch (invalid) |
| zzchk-heat-dock | Docs | codex | FAIL | 0/1 | 394.6 | 4 | 5 | 1 | office: 0 match; office: Document: Heat Pumps vs. Gas Furnaces in Cold Climates / failed-tools: 4 failed (app 4, engine 1); 5 known Jini 404 (check_messages/get_active_context) not counted: web.fetch (invalid), web.fetch (invalid), web.fetch (invalid), web.fetch (invalid) |
| zzchk-thin-main | Docs | claude | FAIL | 0/1 | 43.2 | 1 | 0 | 0 | office: 0 match; office: Document: TCP vs UDP: Basic Differences / failed-tools: 1 failed (app 1, engine 1): web.fetch (invalid) |
| zzchk-thin-main | Docs | codex | FAIL | 0/1 | 159.7 | 1 | 2 | 1 | office: 0 match; office: Document: TCP vs. UDP: Basic Differences / failed-tools: 1 failed (app 1, engine 1); 2 known Jini 404 (check_messages/get_active_context) not counted: web.fetch (invalid) |
| zzchk-thin-dock | Docs | claude | FAIL | 0/1 | 62.9 | 2 | 1 | 0 | office: 0 match; office: Document: TCP vs UDP: Basic Differences / failed-tools: 2 failed (app 2, engine 2); 1 known Jini 404 (check_messages/get_active_context) not counted: web.fetch (invalid), web.fetch (invalid) |
| zzchk-thin-dock | Docs | codex | FAIL | 0/1 | 132.1 | 1 | 3 | 0 | office: 0 match; office: Document: TCP vs. UDP / failed-tools: 1 failed (app 1, engine 1); 3 known Jini 404 (check_messages/get_active_context) not counted: web.fetch (invalid) |

Known 404 = Codex calls to `check_messages` / `get_active_context` that hit the known Jini HTTP 404; they never fail a case.

## Diff against the previous case run (2026-12-03-case.json)

- NEW zzchk-heat-main (claude): fail
- NEW zzchk-heat-main (codex): fail
- NEW zzchk-heat-dock (claude): fail
- NEW zzchk-heat-dock (codex): fail
- NEW zzchk-thin-main (claude): fail
- NEW zzchk-thin-main (codex): fail
- NEW zzchk-thin-dock (claude): fail
- NEW zzchk-thin-dock (codex): fail
- not run this time: docs-save-cited-research (claude), was fail
- not run this time: docs-save-cited-research (codex), was fail

## Flaky

None.
