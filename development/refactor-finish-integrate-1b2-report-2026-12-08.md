# Wave 1B part 2 integration · 2026-12-08

Integrated DoItForMe on `codex/refactor` starting at `542a429859d44b80229a9b0820f9c331cae8f2be`, following the [coordinator brief](codex-jobs/rf-integrate-1b2-1208.md) and adding Open Marketing Lessons last. All four merges used `--no-ff`. The sole push target is `refs/heads/codex/refactor`.

| Step | Source tip | Merge | Lease or follow-up | Gates | Guard fixtures | General / R1d / storage |
| --- | --- | --- | --- | --- | --- | --- |
| Trusted guard base | `985687ba` | — | — | — | — | 587 / 329 / 114 |
| Starting branch | `542a4298` | — | — | — | — | 413 / 304 / 108 |
| M5 Chat and Extensions | `e24feca3` | `a41becd6` | `7a646362`, `15e164d2` | Passed on rerun | Passed | 314 / 256 / 108 |
| M6 Admin, Messaging and Vault | `ae7dca2f` | `df401e47` | `4fc55987` | Passed | Passed | 291 / 251 / 108 |
| Demo runner | `7a79dba3` | `730012a2` | None | Passed | Passed | 291 / 251 / 108 |
| Open Marketing Lessons | `9a4c3f5d` | `a9d82b32` | None | Passed | Passed | 291 / 251 / 108 |

## Lease and conflict notes

- **M5.** Resolved three merge conflicts by keeping the Chat forwarders and carrying the earlier changes to their new owners. The render-tool adapter uses the shared schema normalizer, the data-view composition uses the Tasks table class, and the panel composition uses the optional Meetings binder. The lease landed the neutral chart contract and barrel, Fast API and Codex startup bindings, renderer action and locale wiring, loader inventory, Chat lockfile importer and guard deletions. The barrel conflict preserved the first-call and view-binding exports alongside the chart export. The report's proposed Spanish catalog allowance move was not applied. The translation now supplies `{name}`, so the original finding could be deleted without rekeying it. The first gates run passed the builds but flagged the reworded diagnostic-sink rationale. Restored the original rationale in the moved Codex timing module and reran both checks.
- **M6.** The merge itself was clean. The lease landed the Admin and Vault caller imports, credential masking stylesheet move, Vault UI Kit lockfile importer and exact guard deletions. Combined the Chat and Vault dictionary imports where their lease hunks overlapped. Re-derived the credential input hunk in the Chat surface composition that now injects that input into the Chat feature. Preserved the original AdminKit port-subset rationale above the desktop kit declaration before running gates.
- **Demo runner.** Its [delivery report](demo-runner-report-2026-12-08.md) records passing gates. The merge was clean and needed no lease. The integrated guard fixture check validated the 30-case selector, suite separation and malformed metadata without launching an eval.
- **Open Marketing Lessons.** Its [delivery report](om-lessons-report-2026-12-08.md) records passing gates. Resolved two conflicts by keeping the M5 compatibility forwarders. Ported the chart example and nested validation diagnostics into the Chat feature adapter. Ported progressive CLI sign-in checks into the Extensions Agent Settings view through its injected per-engine host command. No separate lease was supplied.

## Verification

Used Node 24.22.3 and pnpm 10.33.2. Frozen lockfile installs passed after each lease changed an importer. Ran `DIFM_GUARD_BASE=985687bacac9a6285a5ba5ff2721e40a619450d1 pnpm run gates` and `pnpm run guards:fixtures` on each integrated tree. Checked all 13 frozen canvas files against their adoption commit at each step. Each ledger was unchanged or deletion-only relative to the previous step. No ceilings were raised, and no allowances were added, rekeyed or recaptured.

Final guard findings were **291 general** (down 296 from 587), **251 R1d** (down 78 from 329), and **108 storage** (down 6 from 114). The storage scanner reported 52 store sites and zero raw transactions or statements.

No test suites, demo cases, evals, journeys, Vitest, Playwright, browser sessions or app sessions ran.
