# Tool behavior coverage audit — 2026-12-11

At `386a4552`, the allowlist was empty. To check whether any work remained, I compared the exact IDs removed by each coverage commit with the original set in `e83eb05e`. The seven sets had no overlap and together accounted for all 409 IDs.

| Group report | Commit | Exceptions removed |
| --- | --- | ---: |
| [A](tool-coverage-a-report-2026-12-08.md) | `45639b7a` | 56 |
| [B](tool-coverage-b-report-2026-12-08.md) | `ba8d42f9` | 53 |
| [C](tool-coverage-c-report-2026-12-08.md) | `35c43104` | 52 |
| [D](tool-coverage-d-report-2026-12-08.md) | `45a6dbee` | 51 |
| [E](tool-coverage-e-report-2026-12-08.md) | `1bae5469` | 65 |
| [F](tool-coverage-f-report-2026-12-08.md) | `7c6eb4db` | 46 |
| [G](tool-coverage-g-report-2026-12-08.md) | `c3710d08` | 86 |

The group reports record behavior coverage for 405 IDs. Group G also removed four advertisements for unmounted routes (`start_run`, `get_run`, `cancel_run`, `list_agents`). Counting these as successful tool calls would overstate coverage.

The shrink-only check against `origin/main` passed with zero exceptions on both sides. All four tests in `development/tool-coverage/gate.test.mjs` passed. These checks verify the exception inventory and gate logic. This audit did not rerun the live behavior fixtures or demo flows.
