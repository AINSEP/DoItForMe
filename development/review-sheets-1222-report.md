# Spreadsheet fixes and failing checks

Ran on Linux, Node 24, pnpm 10.33.2, guard base d9f6faef.

| Check | Result |
| --- | --- |
| `pnpm run guards`, `pnpm run features:check`, `pnpm run check:quick` | pass |
| Sheet grid, export format, sheet rows, embedded undo, calculator and workbook selection tests | pass |
| Desktop sheet export and analysis, calculator chat, file drop tests | pass |
| Extension skill findings and storage transaction tests | pass |
| PDF fill-and-sign card test | fails: the shared approval card names internal field IDs; the app override is in the chat feature |
| Prerequisites tool-coverage test | fails: the shared MCP bridge masks UUIDs in error text |

Not run: full suites, AI evals, journeys, a browser hand-check.
