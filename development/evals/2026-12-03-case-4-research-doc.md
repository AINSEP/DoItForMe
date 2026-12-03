# AI evals 2026-12-03 (case tier)

Run started 2026-12-03T15:01:29.395Z. Options: `--case docs-save-cited-research --repeat 2 --port 5247 --data-root /Users/la/Programming/DoItForMe-research-check/.difm-test/evals4`. Artifacts (screenshots, logs, data dir): `~/Programming/DoItForMe-research-check/.difm-test/evals4/run-2026-12-03T15-01-29`.

**2 case/engine pairs: 0 pass, 2 fail, 0 flaky, 0 skipped.**

| Case | Page | Engine | Result | Pass rate | Time (s, median) | Failed tools | Known 404 | Approvals | Notes |
|---|---|---|---|---|---|---|---|---|---|
| docs-save-cited-research | Docs | claude | FAIL | 0/2 | 32.1 | 0 | 0 | 0 | sql: 0 rows; first = undefined / url: page at the end: http://localhost:5247/#/office-docs / judge: judge 4/10 (pass >= 8): The reply confirms the save, links the Doc and correctly gives 2015, then 2020, and no support for 2030, but the screenshot shows only the Docs list, not the open Doc, so the inline revision citations, the single-listing Sources section and the statement that 2.7 was the fina |
| docs-save-cited-research | Docs | codex | FAIL | 0/2 | 121.3 | 1 | 2 | 1 | judge: judge 7/10 (pass >= 8): The Doc cites the archived revision for the 2015 plan and the final revision for the January 1, 2020 end, says neither supports 2030, and the reply links the saved Doc; but the visible Doc never says 2.7 was the final Python 2 series, and the Sources list is cut off, so I can't confirm it lists both revisions once. / failed-tools: 1 failed (app 1, engine 0); 2 known  |

Known 404 = Codex calls to `check_messages` / `get_active_context` that hit the known Jini HTTP 404; they never fail a case.

## Diff against the previous case run (2026-12-03-case-3.json)

- NEW docs-save-cited-research (claude): fail
- NEW docs-save-cited-research (codex): fail
- not run this time: zzchk-heat-main (claude), was fail
- not run this time: zzchk-heat-main (codex), was fail
- not run this time: zzchk-heat-dock (claude), was fail

## Flaky

None.
