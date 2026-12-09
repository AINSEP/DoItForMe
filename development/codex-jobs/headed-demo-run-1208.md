# Headed demo run the owner is watching now (Mac, 2026-12-08)

The owner is watching the screen. Demos failed in front of job interviewers. Run every demo case the way a live interview demo would run.

- Repo: /Users/la/Programming/DoItForMe on `main`, after the final merge of the cloud jobs (the coordinator says which sha). Run `git status` (leave untracked files alone), then `pnpm install --frozen-lockfile`. Then run `pnpm run build`: the runner imports the built workspace packages, such as @difm/contracts/dist.
- Run: `DIFM_EVAL_AINSEP_REPO="/Users/la/Programming/AINSEP in Browsers" pnpm run evals --suite demo --engine codex --judge codex --headed`. Don't pass `--data-root`: the demo suite rejects it and makes its own throwaway temp profile for each case. Use the default port 5231. NEVER use port 5176 or the owner's userData.
- You are the ONLY local job. Don't start other tests, builds or Codex runs. If `uptime` load goes over 15, finish the current case, then stop and report.
- Before each case, print one plain line to stdout saying what is being tested, so the owner can follow along.
- Don't fix app code in this job. For each failure, record the case, the failed step, a screenshot path and your best file:line guess. Also add an entry to /Users/la/Programming/Tovu/docs/bug-inbox.md in its format, as `### [DoItForMe] …`. Mark owner-required checkpoints as "owner-required", not as failures.
- No Jini edits, keychain or safeStorage. Don't push anything.
- Report: /Users/la/Programming/DoItForMe/development/headed-demo-run-report-2026-12-08.md, with a table of case, result, time, failed step and evidence path, plus the runner's report path.
