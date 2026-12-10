# Required CI checks

GitHub Actions runs **CI** on pull requests and on pushes to `main` and `codex/refactor`. The guard and tool-coverage checks use the PR base SHA or the push's previous SHA as the trusted guard base.

| Required check | What runs | Where to start on failure |
| --- | --- | --- |
| `gates` | `pnpm run gates`, then `pnpm run guards:fixtures` | Open the failed step in the run log. Fix the reported regression or fixture failure. If the guard base is not an ancestor, integrate that base. Do not recapture a baseline or raise a ceiling. |
| `tool-coverage` | `xvfb-run -a pnpm run tool-coverage` against an isolated fixture and synthetic engine | Open the failing step, then download the `tool-coverage` artifact. Read the `failures` array in `tool-coverage.json`, check `tool-catalog.json` for availability, and open `screenshots/` if present. A failure before the browser or report starts may leave only logs. |
| `test` | `pnpm test` builds the workspaces and runs the deterministic demo regressions and desktop suite. CI installs Playwright Chromium and FFmpeg for the headless workbook and slide artwork checks. | Open the test log and fix the failing assertion or its cause. The suite uses local fixtures and requires no real engine accounts. |

For an **Uncovered tool**, add a deterministic behavior test that invokes the exact tool ID and checks the result, state change, or receipt. Do not add an exception. For **Remove stale exception**, delete that ID's key from `development/tool-coverage/allowlist.json` in the same change that covers or removes the tool. The list is shrink-only. Rerun the gates and tool coverage after the change. See the [coverage guide](tool-coverage/README.md) for details.

## Quick pre-push lint

Run `pnpm run lint:quick` before every push. It checks changed TypeScript and JavaScript files against the branch's merge base with `origin/main`, including staged, unstaged and untracked files. It uses Oxlint for complexity, function length, nesting depth and empty blocks in the same paths as the generic ESLint rules. Those rules also apply to tests in those paths. ESLint's test and canvas exemptions apply only to custom rules.

<!-- Oxlint omits sonarjs/cognitive-complexity and the custom difm/* ESLint rules. -->
This is a local check. CI still uses ESLint as the source of truth and runs the full gates.

## Enable branch protection

The repository owner sets this up after all three jobs have run at least once so GitHub can offer their check names.

1. Open the repository's **Settings → Branches**. Under **Branch protection rules**, edit the existing rule for `main` or click **Add classic branch protection rule** and enter `main` in **Branch name pattern**.
2. Check **Require status checks to pass before merging**. In **Search for status checks in the last week for this repository**, search for and select `gates`, `tool-coverage`, and `test` from GitHub Actions.
3. Click **Save changes** (or **Create** for a new rule). Repeat for `codex/refactor`, keeping any other existing protection settings.
