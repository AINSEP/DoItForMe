# Cloud demo run with video, branch codex/rf-demo-cloud-run

The owner wants to SEE the demo tests run. Demos failed in front of job interviewers, so each flow counts as a live interview demo. This job runs, in Codex Cloud, every demo-script case (or part of a case) that can honestly run here, and records video the owner can watch.

Start from `origin/codex/refactor` (it has the demo runner: `pnpm run evals --suite demo`).

1. Run `pnpm run evals --list --suite demo`. For each of the 30 cases, classify it: **cloud-runnable** (no real engine login, no owner-only native act, no real Google/Chrome account), **partly runnable** (the fixture checks, seeded data, owner checkpoints driven through the UI, and rendered-state assertions can run, but the AI turn needs a real engine), or **Mac-only**. Put the table in the report.
2. For cloud-runnable and partly runnable cases, run them in this sandbox with Playwright **video and trace on**. Use a scripted/synthetic engine **only** for the non-AI parts, and label those results "harness/fixture check, not an AI pass". Never count a synthetic engine reply as an AI pass. Never weaken an assertion or mark a failure as known.
3. Chromium: an earlier job got HTTP 403 downloading Playwright's Chromium. Use the Chromium that worked for the codex/rf-om-lessons timing runner (see `development/om-lessons-report-2026-12-08.md`), or an apt/system Chromium, or Electron under `xvfb-run -a`. If none works, stop and report exactly what failed.
4. Commit the videos (webm, compressed, total under 60 MB) and the per-case Markdown/JSON results under `development/evals/demo-cloud-run-2026-12-08/`, with an `index.md` linking each video next to its pass, fail or not-runnable result. If a case fails because of an app bug, write a failing test for that bug and log it in the report under "Bugs found" with file:line. Do not fix app code in this job.

This job MAY run demo-script cases, but only in this cloud sandbox. Still no journeys, no headed Mac runs.

Report: `development/demo-cloud-run-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=<the codex/refactor tip you start from> pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only your own branch. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
