# CI guard fixture report — 2026-12-08

- Branch: `codex/ci-guard-fixtures`
- Starting commit: `816499bc02a75f84683444b83806611a141f5658`
- Fix commit: `0caedf3493657957d93bdf79df920f5d87edff88`
- Trusted guard base: `2279ab1d1f1709889718af778588b6b92e2ef9d4`

## Cause and fix

With `CI=true`, typescript-eslint 8.65.0 infers single-run mode and caches a TypeScript Program per `parserOptions.project` path. `lintScopes()` created the Program when only the feature renderer TSX existed. `rendererUi()` later wrote the frozen canvas samples under the same tsconfig. Its `include` glob matched them on disk, but they were absent from the cached Program. This was not a wrong `tsconfigRootDir`, a `projectService` problem, or a build-order dependency.

`rendererUi()` now writes its complete fixture tree and renderer tsconfig under a separate temporary project root before linting. Both frozen canvas fixture copies contain a raw `fetch` and must report `lint/difm/renderer-effects`. The existing assertions still verify that the frozen files receive none of the four UI-rule findings and that those rules catch violations on non-frozen files. No production lint config, guard allowance, baseline, ceiling, or Jini package changed.

## Local verification

Started from clean checkouts of the starting and fix commits. Used the shell equivalents of `.github/actions/setup-ci` with Node `24.22.3`, Corepack and the locked pnpm `10.33.2`. The managed Debian environment did not grant privileged apt access, so `bash scripts/install-headless-deps.sh --required` could not run its apt commands. The existing libraries were sufficient for these checks, which do not use Xvfb. Corepack's shim and the pnpm store were placed in writable temporary directories. The install and checks ran in this order with `CI=true` and `GITHUB_ACTIONS=true`:

```sh
pnpm install --frozen-lockfile
DIFM_GUARD_BASE=2279ab1d pnpm run gates
pnpm run guards:fixtures
```

Before the fix, install and gates exited `0` and fixtures exited `1`. The assertion in `rendererUi()` reported the same two errors as Actions:

```text
The file was not found in any of the provided project(s): src/renderer/views/CanvasEditor.tsx
The file was not found in any of the provided project(s): src/renderer/pages/design/BoardCanvas.tsx
```

The original script also passed outside CI and passed with `CI=true` and the diagnostic override `TSESTREE_SINGLE_RUN=false`. The fixed script passed both in and out of CI without the override. Parser debug output in CI mode showed two Programs constructed under distinct tsconfig paths. The override was used only to diagnose the original script.

After the fix, install, gates, and fixtures all exited `0` in the clean CI-mode checkout. The guard count stayed at 268 against the same trusted base. Selected output:

```text
Playbook fixture check passed (538 fixture names).
Renderer UI fixtures confirmed names, visible dialog X controls, friendly MIME labels, theme colors, exclusions and shrink-only debt.
Frozen canvas fixtures still report renderer-effect violations in CanvasEditor.tsx and BoardCanvas.tsx.
Guard fixture diagnostics confirmed. Edge, bind, exact rename, moved and increased debt, CSS, feature TSX, rationale, and error handling.
```

## GitHub Actions

`gh run view 48182812066` confirmed that the [original run](https://github.com/AINSEP/DoItForMe/actions/runs/48182812066) on `7937891c966e9df7f858bb0c874178a94b012848` passed `test` and `tool-coverage`. The `gates` job passed `Run gates` and failed `Run guard fixtures`. GitHub returned the job and step statuses, but the separate log archive endpoint returned `Forbidden`.

After pushing `0caedf34`, `gh run list --branch codex/ci-guard-fixtures` exited `0` with no runs. The workflow runs on pull requests and on pushes to `main` and `codex/refactor` only, and no open pull request existed for this branch. No workflow trigger or pull request was changed. The three hosted jobs remain unverified for the fix. Only `codex/ci-guard-fixtures` was pushed.
