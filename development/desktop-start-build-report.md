# Desktop development build timings

Baseline measured from main on Linux with Node 24.22.3 and pnpm 10.33.2.
The clean run started without build outputs. The edited run appended a comment to the desktop main entry point.
Times are wall-clock seconds. Totals sum the listed commands and exclude outer pnpm launch overhead.

| Step | Clean | Unchanged | One main file edited |
| --- | ---: | ---: | ---: |
| Six workspace package builds (parallel) | 8.297 | 6.401 | 8.363 |
| TypeScript workspace references | 52.619 | 0.727 | 0.978 |
| Copy feature assets | 0.131 | 0.089 | 0.115 |
| Repeat PDF | 2.847 | 2.322 | 3.024 |
| Repeat MCP OAuth | 2.108 | 2.190 | 1.927 |
| Repeat Memory | 2.080 | 1.876 | 1.873 |
| Repeat Sheets | 3.649 | 3.496 | 3.321 |
| Repeat Scheduler | 2.369 | 1.836 | 1.873 |
| Clean desktop output | 0.217 | 0.126 | 0.113 |
| Bundle agent plugins | 12.112 | 12.242 | 11.971 |
| Bundle browser companion | 1.536 | 1.996 | 1.763 |
| Compile desktop main | 9.838 | 11.045 | 11.603 |
| Build preload | 2.320 | 3.058 | 2.318 |
| Total | 100.123 | 47.404 | 49.242 |

## Development build after the change

| Scenario | Before (s) | After (s) | What ran after |
| --- | ---: | ---: | --- |
| Clean / forced | 100.123 | 132.889 | All development steps |
| Nothing changed | 47.404 | 1.036 | Cache validation |
| One desktop main file edited | 49.242 | 11.571 | Desktop main compilation |

The after values include the outer pnpm invocation. The forced build runs each package and reference project independently, which costs more on a cold build than the baseline's parallel package build and single TypeScript reference process.

The desktop launcher uses the same runner for startup and main-process restarts. Each step records a source and configuration fingerprint, the upstream build fingerprints, and its emitted files. Changed compiler and bundle steps clean the outputs they own before rebuilding. The cache is ignored by Git and updates after a successful build with stable inputs and outputs. Set `DIFM_DESKTOP_FRESH=1` when launching to force the initial build.

Both the development and clean release paths still emit the workspace packages. The second set of five identical package builds was removed from `prebuild:main`. CI, packaging and web builds use their existing build paths.

## Verification

- Checked latest main before each part. The timing report, incremental runner, runner tests, and inline Learning count were all missing.
- The Linux build completed in all three timing scenarios. The unchanged run skipped all steps and the edit rebuilt desktop main only.
- `pnpm run check:quick` passed before the baseline, runner, tests and sidebar pushes. The new unit tests cover source and asset changes, metadata, Node version, upstream dependencies, missing files, failed and interrupted builds, deletion cleanup and forced builds. Full checks run on GitHub.
- The fingerprints assume installed third-party dependencies match the lockfile. Edits directly inside `node_modules` with the same lockfile, or concurrent release and development builds writing to the same output directories, are outside the cache's coordination.

Jini check: n/a
