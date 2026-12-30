# F121 editor hook injection

Merged `origin/main` into `cloud/complexity-refactor-1218`. `WordProcessor` defaults its injected editor hook to `useWordEditor`. `SimpleMenus` supplies `useSlashMenuPosition` to `SlashMenu`.

Both editor-package checks passed:

- `pnpm exec tsrs -p tsconfig.json --noEmit`
- `pnpm exec oxlint -c ../../.oxlintrc.json src`

PR #119 defines 43 tests in nine behavior test files before and after the fixes. The files are byte-identical. The repository inventory went from 137 to 138 test and spec files when main added the approval-interruption suite. The hook fixes kept the inventory at 138. These are source counts. Full test execution and gates run in CI.
