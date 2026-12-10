# PR 16 TypeScript CI fix

Tasks now imports `defaultBrowserAccess` once and imports `DesktopScheduleInput` from the same contract. The single `jobIdentity` still excludes browser access from recurring prompt comparisons. PDF signing now narrows direct coordinate fields before sending them to placement, while blank IDs still go through blank resolution.

The previous local Node tests transpiled TypeScript without typechecking. The CI compiler caught the duplicate declarations, missing type import, and PDF field-union mismatch.

- Both `pnpm exec tsc --noEmit` package checks passed using temporary configs that extend the Tasks and Documents tsconfigs. The direct runs found missing workspace declaration outputs in this checkout. The temporary configs resolved workspace dependencies from source or current declarations, without changing either package's checking options.
- All 33 targeted Node tests passed, covering schedule equivalence, reminder commands, and PDF signing. No full suite, gates, or tool-coverage run was made.
