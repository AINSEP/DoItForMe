# AI evals 2026-12-03 (case tier)

Run started 2026-12-03T14:03:09.129Z. Options: `--case docs-save-cited-research --port 5247 --data-root /Users/la/Programming/DoItForMe-research-check/.difm-test/evals`. Artifacts (screenshots, logs, data dir): `~/Programming/DoItForMe-research-check/.difm-test/evals/run-2026-12-03T14-03-09`.

**2 case/engine pairs: 0 pass, 2 fail, 0 flaky, 0 skipped.**

| Case | Page | Engine | Result | Pass rate | Time (s, median) | Failed tools | Known 404 | Approvals | Notes |
|---|---|---|---|---|---|---|---|---|---|
| docs-save-cited-research | Docs | claude | FAIL | 0/1 | 39.2 | 0 | 0 | 0 | sql: 0 rows; first = undefined / url: page at the end: http://localhost:5247/#/office-docs / judge: judge 3/10 (pass >= 8): The reply confirms the save, links the Doc and covers 2015, 2020 and no support for 2030, but the screenshot shows only the Docs list, so I could not check the Doc's citations beside each claim, its Sources section or that it calls 2.7 the final Python 2 series. |
| docs-save-cited-research | Docs | codex | FAIL | 0/1 | 133.3 | 0 | 2 | 1 | judge: judge 7/10 (pass >= 8): The screenshot shows the 2015 claim cited to the earlier snapshot, the 2020 end-of-support claim cited to the later one, and a no-2030 section, and the reply confirms the save with a Doc link; but the Sources section and the 'final Python 2 series' point aren't visible, so I can't verify them. |

Known 404 = Codex calls to `check_messages` / `get_active_context` that hit the known Jini HTTP 404; they never fail a case.

## Diff against the previous case run (2026-12-02-case-3.json)

- NEW docs-save-cited-research (claude): fail
- NEW docs-save-cited-research (codex): fail
- not run this time: stress-weather-trip (claude), was fail
- not run this time: stress-my-week-page (claude), was fail
- not run this time: stress-weekly-review-skill (claude), was fail

## Flaky

None.
