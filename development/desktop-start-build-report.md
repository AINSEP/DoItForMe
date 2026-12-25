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

Main and this branch, timed in alternation on one Linux machine (4 cores, 15 GB) with Node 24.
Each value is the median of three rounds in seconds, with the range in brackets, including the outer pnpm invocation.
Main runs `build:main`, which is what its launcher runs. The branch runs `build:dev`. This machine differs from the baseline one above, so compare within this table.

| Scenario | Main (s) | Branch (s) | What the branch ran |
| --- | ---: | ---: | --- |
| Clean | 58.5 (55.0–64.8) | 45.1 (43.9–53.0) | All steps |
| Nothing changed | 26.5 (23.3–27.0) | 0.7 (0.6–0.7) | Cache validation |
| One desktop main file edited | 24.3 (22.7–27.4) | 6.7 (6.6–6.8) | Desktop main |
| One contracts file edited, same types | 25.5 (25.4–27.0) | 9.1 (8.8–9.8) | Reference projects, agent plugins, desktop main, preload |
| One contracts file, exported type added | 55.5 (50.0–63.0) | 40.0 (33.6–43.4) | Same as above |
| One feature core file edited | 26.3 (25.4–31.1) | 10.6 (9.0–12.2) | Same as above |

No scenario is slower than main.

## How it works

The six other packages each have a cached step. The TypeScript reference projects are one step running `tsc -b tsconfig.workspaces.json` followed by the feature asset copy, so TypeScript skips dependents whose declarations did not change. Independent steps run up to three at a time.

`tsc -b` does not look at its own outputs, so before each run the step removes files in `dist` that no current source or asset produces, and drops the build info of any project with a missing or altered output. A compile that was killed leaves no output manifest, so the next one trusts nothing. Desktop main, agent plugins and preload rebuild when the packages they use do.

Saving a file restarts Electron only if the main process or a bundle it loads can use it. Interface folders, tests and ordinary documentation do not.

The launcher uses the same runner for startup and restarts. Set `DIFM_DESKTOP_FRESH=1` to force the initial build. CI, packaging and web builds use their existing build paths. `prebuild:main` no longer builds five packages a second time.

## Verification

- A clean development build and a clean main build of the same sources produced identical paths and bytes for 4,280 files, excluding TypeScript build info and the renderer.
- In the real tree, deleting a built feature file restored it, and adding then removing a contracts source left no emitted JavaScript behind.
- Unit tests run a real two-project `tsc -b` for deleted and renamed sources and assets, missing and altered outputs, type errors and an interrupted compile. A table test covers which paths restart Electron, including Windows separators.
- Native Electron startup, live restarts, and macOS and Windows packaging were not exercised.

## Limits

- The fingerprints assume installed third-party dependencies match the lockfile. Edits directly inside `node_modules` with the same lockfile, or concurrent release and development builds writing to the same output directories, are outside the cache's coordination.
- Any file in a reference project, including a test or an interface file, reruns that step and its dependents at the next build, though it no longer restarts the app.

Jini check: n/a
