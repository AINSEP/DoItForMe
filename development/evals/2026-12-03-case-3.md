# AI evals 2026-12-03 (case tier)

Run started 2026-12-03T14:44:47.514Z. Options: `--case zzchk-heat-main,zzchk-heat-dock:claude --port 5247 --data-root /Users/la/Programming/DoItForMe-research-check/.difm-test/evals3`. Artifacts (screenshots, logs, data dir): `~/Programming/DoItForMe-research-check/.difm-test/evals3/run-2026-12-03T14-44-47`.

**3 case/engine pairs: 0 pass, 3 fail, 0 flaky, 0 skipped.**

| Case | Page | Engine | Result | Pass rate | Time (s, median) | Failed tools | Known 404 | Approvals | Notes |
|---|---|---|---|---|---|---|---|---|---|
| zzchk-heat-main | Docs | claude | FAIL | 0/1 | 155.7 | 3 | 1 | 1 | office: 0 match; office: Document: Heat Pumps vs Gas Furnaces in Cold Climates / failed-tools: 3 failed (app 3, engine 2); 1 known Jini 404 (check_messages/get_active_context) not counted: web.fetch (invalid), view.get (invalid), doc.export (invalid) |
| zzchk-heat-main | Docs | codex | FAIL | 0/1 | 436.1 | 4 | 7 | 1 | office: 0 match; office: Document: Heat Pumps vs. Gas Furnaces in Cold Climates / failed-tools: 4 failed (app 4, engine 0); 7 known Jini 404 (check_messages/get_active_context) not counted: web.fetch (invalid), web.fetch (invalid), web.fetch (invalid), web.fetch (invalid) |
| zzchk-heat-dock | Docs | claude | FAIL | 0/1 | 160.8 | 5 | 5 | 1 | office: 0 match; office: Document: Heat Pumps vs Gas Furnaces in Cold Climates / failed-tools: 5 failed (app 5, engine 2); 5 known Jini 404 (check_messages/get_active_context) not counted: web.fetch (invalid), web.fetch (invalid), web.fetch (invalid), web.fetch (invalid), web.fetch (invalid) |

Known 404 = Codex calls to `check_messages` / `get_active_context` that hit the known Jini HTTP 404; they never fail a case.

## Diff against the previous case run (2026-12-03-case-2.json)

- not run this time: zzchk-heat-dock (codex), was fail
- not run this time: zzchk-thin-main (claude), was fail
- not run this time: zzchk-thin-main (codex), was fail
- not run this time: zzchk-thin-dock (claude), was fail
- not run this time: zzchk-thin-dock (codex), was fail

## Flaky

None.
