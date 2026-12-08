# Job: make the demo-script cases runnable (2026-12-08)

Owner decision (12-08): the demo cases WILL be run (on the Mac, by local Codex, after this job), and
every one is treated as a live interview demo. This job makes them executable and honest. It writes
code; it does not run the cases (Codex Cloud has no engine logins).

Branch: `codex/rf-demo-runner` (this branch, based on `codex/rf-demo-script` 29d0a6b0). Push only here.
Read first: `development/demo-script-coverage-2026-12-08.md` (esp. "fixture work" rows),
`development/demo-audit-2026-12-08.md` §3-§4, `evals/run.mjs`, `evals/lib/*`.

## Do
1. Runner honors every metadata field the 30 cases in `evals/scenarios/demo-script-*.json` declare:
   - `clock` + time zone: one civil clock and zone applied to BOTH the host (main/server process) and the
     renderer, with monotonic elapsed time kept real so timeouts and inter-turn SQL windows work, plus a
     controlled advance for reminder cases (no overnight waits). Use an eval-only seam injected at launch;
     no product behavior change when the seam is absent.
   - `fixtureRequirements`: fail the case up front, clearly, when a requirement is missing; never skip silently.
   - `fixtureCheckpoints`: execute them and record their evidence in the report.
   - `ownerCheckpoint`: in automated runs, the driver performs the owner's act through the same UI path
     (approval card, grant, decline) and records it; human-only native acts (OS picker etc.) are marked
     `owner-required` in the report and counted separately, never as passes.
2. Build the fixture work the coverage map lists (seeded IDs, carried generated IDs across checkpoints,
   OOXML zip inspection for slides, reminder receiver/outbox evidence, local-Calendar SQL + rendered detail
   matcher that does not read the fake Google provider). Calendar cases must assert stored start AND end
   instants and the rendered local times.
3. Add a `--suite demo` (or equivalent) selector so `pnpm run evals --suite demo --engine codex` runs exactly
   the 30 cases on its own port with a throwaway data root.
4. `pnpm run evals --list --suite demo` must list all 30 and validate their metadata without launching.
5. Keep cases strict. Do not weaken any assertion to make a case easier; if a case is wrong, fix it and say why.

## Don't
- Don't run the cases, other evals, journeys, Vitest or Playwright. Gates + guards:fixtures only.
- Don't change product code beyond an eval-only, launch-injected clock seam (document it in the report).
- Don't edit Jini, use the OS keychain/safeStorage, touch port 5176 or owner userData.

## Report
`development/demo-runner-report-2026-12-08.md`: what each metadata field now does, the clock seam, fixture
work done/left, the exact Mac command to run the suite, and gates results.
