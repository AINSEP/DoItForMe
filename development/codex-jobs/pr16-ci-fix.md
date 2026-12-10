# PR 16 TypeScript CI fix

Tasks now imports `defaultBrowserAccess` once and imports `DesktopScheduleInput` from the same contract. The single `jobIdentity` still excludes browser access from recurring prompt comparisons. PDF signing now narrows direct coordinate fields before sending them to placement, while blank IDs still go through blank resolution.

The previous local Node tests transpiled TypeScript without typechecking. The CI compiler caught the duplicate declarations, missing type import, and PDF field-union mismatch.

- Both `pnpm exec tsc --noEmit` package checks passed using temporary configs that extend the Tasks and Documents tsconfigs. The direct runs found missing workspace declaration outputs in this checkout. The temporary configs resolved workspace dependencies from source or current declarations, without changing either package's checking options.
- All 33 targeted Node tests passed, covering schedule equivalence, reminder commands, and PDF signing. No full suite, gates, or tool-coverage run was made.

## Readonly run options follow-up

Both scheduled/text and task runs now append browser guidance to a new `TurnPlan` and new `runOptions`, retaining the existing prompt content and readonly type. The regression freezes the task planner's options and checks for guidance in both run paths. Before the fix, the two task cases failed on the assignment. Afterward, all five browser-policy cases passed.

**5 Whys**

1. Desktop CI reported TS2540 because both background branches assigned to `systemPromptOverlay`.
2. The assignments were invalid because Jini's `RunOptions` makes that property readonly, and the Desktop branches decorated the planner's object in place.
3. The previous verification missed it because the compiler was run only against Tasks and Documents, as recorded above. The Node tests alone did not check types.
4. That selection came from the preceding CI diagnostics, not from the full list of changed paths.
5. The diagnostics were incomplete because the CI build and typecheck commands in `package.json` and `apps/desktop/package.json` stop after the first failing step.

**Root + layer** — App turn-policy code mutated a readonly option, and app verification treated fail-fast CI diagnostics as the list of packages to check.

`git diff --name-only origin/main..HEAD` against `7f6029da` mapped to seven TypeScript packages. Desktop's `pretypecheck` passed, and each of these configs was then checked independently so a failure could not skip the others.

| Paths | Checked configs | Result |
| --- | --- | --- |
| `apps/desktop` | `tsconfig.main.json`, `tsconfig.web.json`, `tsconfig.preload.json`, `tsconfig.renderer.json`, `tsconfig.scripts.json`, `tsconfig.host-source.json` | Pass |
| `plugins/agent/ainsep` (no separate package config) | Covered by Desktop's `tsconfig.scripts.json` | Pass |
| `features/chat`, `features/documents`, `features/tasks` | Each package's `tsconfig.json` | Pass |
| `packages/commands`, `packages/contracts`, `packages/pdf` | Each package's `tsconfig.json` | Pass |
| `development` (no package TypeScript sources changed) | Behavior suite syntax and route/tool parity | Pass |

All 59 targeted Node checks passed across the seven changed `.test.ts` files plus `calendar-time.test.ts` and `tasks-schedules.test.ts`. Three changed browser-backed cases in `behavior-b.test.mjs` could not reach their assertions because the sandbox refused the fixture's loopback listener (`listen EPERM`) and the escalation request failed. The optional PDF fixture suite reported ten XFA failures, all reproduced from a freshly built `origin/main` archive. No full CI gate or full tool-coverage run was made.
