# Research docs: Sources section and research-skill hint

Task 29 of the 2026-12-14 Savant fix list, from the 2026-12-03 research-doc evals.

## Changes

- `features/notes-office/src/tools/document.ts`: added the exported `researchSourcesHint` sentence and appended it to the `doc.insert` description.
- `features/notes-office/src/tools/office.ts`: appended the same hint to the `doc.create` description for Documents (not Spreadsheets).
- `plugins/agent/web-search/skills/research-with-citations/SKILL.md`: a saved research Doc now requires a final **Sources** heading with every URL cited in the body, one per line, each line the page title linked to its URL plus the fetch observation date, deduplicated and exact.
- `features/notes-office/src/tools/document.test.ts`: new unit test asserting that both `doc.create` and `doc.insert` carry the hint.
- `package.json`: added `test:notes-office` and included it in `test`, so CI runs the new test.

## What I ran

Only `git diff` and `git status`. The owner's rule for this run is no test suites, builds, type checks or linters; cloud CI runs them in the morning.

## Not verified

The new test was written but not executed, as instructed. `pnpm test` in CI now includes `test:notes-office`.
