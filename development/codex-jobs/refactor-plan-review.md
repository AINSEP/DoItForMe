# Job: review the DIFM refactor master plan (read-only)

The owner wants a full refactor of DIFM, and you are the reviewer who approves the plan or changes it before any code moves. Do NOT change code in this job.

## Read
1. `development/refactor-master-plan-2026-12-06.md`: the plan you review.
2. `development/repo-audit-2026-12-06.md`: the findings it is built on.
3. `development/refactor-inputs-tovu-2026-12-06.md`: the freeze list and the port pattern.
4. The private app template at `/Users/la/Programming/Tovu/docs/ai-app-template.md`, §1, §1b, §3, §3b and §10.
   - Read it in place. Never copy its text into this repo; cite section numbers only.
5. Guard setups the plan wants to copy. Check that they exist and fit DIFM:
   - `/Users/la/Programming/Jini/eslint.config.mjs`
   - `/Users/la/Programming/Jini/scripts/check-{complexity,size,hook-injection,why-comments}.mjs` and `lib/debt-base.mjs`
   - `/Users/la/Programming/Tovu/eslint.config.mjs`
   - `/Users/la/Programming/Open-Marketing/development/scripts/boundaries.mjs`
6. The real code under `apps/desktop/src`, `packages/` and `plugins/`. Spot-check the plan's claims: file lists, cycles, slice boundaries and the order of jobs.

## Answer in `development/refactor-plan-review-2026-12-06.md`
1. **Verdict:** APPROVE, APPROVE WITH CHANGES, or REWORK.
2. **Wrong or missing:** facts the plan gets wrong, files a slice is missing, and hidden couplings that would make parallel Wave 2 jobs collide.
3. **Order:** is the wave and job order right? Answer the plan's three open questions with a recommendation each.
4. **Guards:** which of the Jini, Tovu and OM scripts to copy as-is, which to adapt, and which to skip, with exact source paths. Give the baseline approach for each.
5. **Slice map:** a corrected table assigning every file in `apps/desktop/src/main/*` (top level) and `renderer/pages/*` to a slice, or to `shared`/`composition`. Flag anything ambiguous.
6. **Job briefs:** for each job in Waves 0–2, a ready-to-paste brief of 10–25 lines for `development/codex-jobs/refactor-<job>.md`. Each brief covers scope, the files it touches, done-when, and how to verify without local checks. Write each brief as its own file in `development/codex-jobs/`, too.
7. **Risks:** the top 5 ways this refactor could break the app, and how each job guards against them. Think about the iron rule (parity), i18n, IPC channels, preload, and the packaged build.

## Rules
- Read-only on code. Write only the review file and the job brief files.
- Never touch the 13 frozen canvas files, Jini, port 5176 or the owner's userData.
- No gates, typecheck, lint, build, tests or browsers on this Mac (owner rule).
- Commit the review and the briefs with explicit `git add`. Don't push.
