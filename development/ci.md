# Required CI checks

GitHub Actions runs **CI** on ready (non-draft) pull requests and on pushes to `main`. A draft PR's jobs are skipped, and CI starts when the PR is marked ready. A newer push to a PR branch cancels that branch's older run. Runs on `main` are never cancelled. The guard and tool-coverage checks use the PR base SHA or the push's previous SHA as the trusted guard base.

Every check runs even after another one fails, and the job still ends red. In a workflow, put `if: ${{ !cancelled() }}` on each check step and `fail-fast: false` on a matrix. In a package script, list checks with `scripts/run-all.mjs` instead of `&&`, and use `--no-bail` for a recursive run. Publish, deploy and release steps get none of this: they run only when everything passed.

| Required check | What runs | Where to start on failure |
| --- | --- | --- |
| `gates` | `pnpm run gates`, then `pnpm run guards:fixtures` | Open the failed step in the run log. Fix the reported regression or fixture failure. If the guard base is not an ancestor, integrate that base. Do not recapture a baseline or raise a ceiling. |
| `tool-coverage` | `xvfb-run -a pnpm run tool-coverage` against an isolated fixture and synthetic engine. It also runs the other tests that need the built web host (`needsWebHost` in `development/scripts/lib/test-suites.mjs`). | Open the failing step, then download the `tool-coverage` artifact. Read the `failures` array in `tool-coverage.json`, check `tool-catalog.json` for availability, and open `screenshots/` if present. A failure before the browser or report starts may leave only logs. |
| `test` | `pnpm test` builds the workspaces and runs every other test file in the repository. Files named `*.test.*`, `*.spec.*` or `*.selftest.*` are discovered automatically; don't list them in a script or workflow. CI installs Playwright Chromium and FFmpeg for the headless workbook and slide artwork checks. | Open the test log and fix the failing assertion or its cause. The suite uses local fixtures and requires no real engine accounts. |

Two more workflows run on the same events and are not required checks:

| Workflow | What runs | Where to start on failure |
| --- | --- | --- |
| `Coverage` | `xvfb-run -a pnpm run coverage`: every test under V8 coverage, then `evaluateFloor` from `@jini-ai/devops` against `development/coverage/floors.json`. Takes about 35 minutes. | Read the `Coverage below the floor` line and download the `coverage` artifact. Add tests; do not lower a floor. |
| `Package smoke` | Builds the unpacked Linux app, checks its packaged dependencies and boots it. Runs on every push to `main`, and on a ready pull request that changes a path listed in `.github/workflows/package-smoke.yml`. | Open the failed step in the run log. |

The test runners pass `--test-timeout` (`testTimeoutFlag` in `development/scripts/lib/test-suites.mjs`), so a hung test fails by name.

The `gates` job builds the workspaces once and sets `DIFM_WORKSPACES_BUILT=1` so later scripts reuse that build. Don't set it locally: it skips the build even when sources changed.

For an **Uncovered tool**, add a deterministic behavior test that invokes the exact tool ID and checks the result, state change, or receipt. Do not add an exception. For **Remove stale exception**, delete that ID's key from `development/tool-coverage/allowlist.json` in the same change that covers or removes the tool. The list is shrink-only. Rerun the gates and tool coverage after the change. See the [coverage guide](tool-coverage/README.md) for details.

## Quick pre-push check

Before every push, run `pnpm run check:quick` (Oxlint, tsrs and changed-file guards for boundaries, hook injection, rationale, missing translations and dialog close controls). Never run full lint, typecheck or gates on the owner's Mac; CI runs them.

Both checks compare against the branch's merge base with `origin/main` and include staged, unstaged and untracked files. Oxlint checks complexity, function length, nesting depth and empty blocks in the same paths as the generic ESLint rules. The type check selects projects from the changed `.ts` and `.tsx` files and checks each selected project once, in sequence.

<!-- Oxlint omits sonarjs/cognitive-complexity and the custom difm/* ESLint rules. -->
This is a local check. CI still runs the full gates with ESLint.

## Type checks

tsrs does both the type checks and the TypeScript builds. Type checks that write nothing run through `scripts/tsrs.mjs`, the one place that sets their flags: the `typecheck` scripts CI runs, `typecheck:quick` and `typecheck:tsrs` (every tsconfig in the repository). Builds call the `tsrs` bin (`-p` or `-b`). The `typescript` package stays for the code that imports its compiler API.

TypeScript 7, which tsrs follows, checks side-effect imports such as CSS by default. `tsconfig.base.json` and `packages/sheets/tsconfig.json` turn that off.

## Enable branch protection

The repository owner sets this up after all three jobs have run at least once so GitHub can offer their check names.

1. Open the repository's **Settings → Branches**. Under **Branch protection rules**, edit the existing rule for `main` or click **Add classic branch protection rule** and enter `main` in **Branch name pattern**.
2. Check **Require status checks to pass before merging**. In **Search for status checks in the last week for this repository**, search for and select `gates`, `tool-coverage`, and `test` from GitHub Actions.
3. Click **Save changes** (or **Create** for a new rule). Keep any other existing protection settings.
