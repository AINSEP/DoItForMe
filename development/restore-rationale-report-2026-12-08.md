# Restore lost rationale and stabilize coverage fixtures

Branch: `codex/restore-rationale`. Started at `f45fdc352a902054e7846db0b5b9fbc6e13b962e`. Implementation at `53be0a49b8501f53fb6ee1a9a17a5cb3adcd714a`.

The rationale guard compares exact normalized comment blocks in the committed source. The change restores the still-relevant blocks alongside their code and explicitly labels historical wording where the model, tool names, or runner behavior changed. The removed local discovery schema now has a pointer to `search_tools`, and failed `run_command` input returns repair details inline, with `describe_tool` as the standalone schema lookup. The record-query, structured error field, local Calendar fixture, per-target approval, eval isolation, and injected panel-list explanations are preserved. No runtime logic, guards, allowances, baselines, parity rows, or Jini packages changed.

The first gate run after restoring the rationale reached the guard with zero lost-rationale rows. It caught one new lint finding because a standalone comment pushed `defineCommand` from 50 to 51 lines. The explanation now sits inline with `handlesApproval`, keeping the function at 50 lines.

The recording test previously polled the start phase a fixed number of times, then stopped without waiting for the encoder to write data. It now observes a nonempty `dataavailable` event from Chromium's real recorder before invoking stop. The synthetic input, saved WebM, exact-open, discard, and decoy checks are unchanged. The Sheets fixture's direct seed write now waits up to five seconds for a transient SQLite writer lock on the live fixture, matching the existing Group A fixture convention. It does not retry the suite or suppress lock failures.

## Verification

Node 24.22.3 and pinned pnpm 10.33.2. `pnpm install --frozen-lockfile` passed.

| Check | Starting tip | Implementation |
| --- | --- | --- |
| Direct rationale scan against `70849242abdab034cac7a2bdf31d80267305fba7` | 9 `why/lost-rationale` findings | 0 |
| Direct rationale scan against `8f5490a3b426483aa38cc05b871c49d42c731d86` | 0 | 0 |
| `DIFM_GUARD_BASE=70849242 pnpm run gates` | — | Passed: 225 general findings within allowance, zero strict findings |
| `DIFM_GUARD_BASE=8f5490a3 pnpm run gates` | — | Passed: 225 general findings within allowance, zero strict findings |
| `pnpm run guards:fixtures` | — | Passed, including the rationale negative fixture |
| `pnpm test` | — | Passed, 72 tests across the three test runs |
| Focused Node tool-coverage checks with headless Chromium | Reported CI recording flake and C3 Sheets `SQLITE_BUSY` | Both tests passed in each of three runs, 6/6 total |

Both gate runs also reported 695 routes and IPC actions with zero classification errors, 248 R1d findings within allowance, 108 storage schema entries with zero raw transactions or statements, and a passing 538-name playbook check.

GitHub confirmed CI run `48208651950` failed its tool-coverage job, but returned HTTP 403 on the raw job log. The recording race was identified from the test and recorder implementation, not from an unverified CI stack trace. No demo scripts, AI evals, journeys, headed runs, or Mac checks were run.
