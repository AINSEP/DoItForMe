# Six-package test coverage, 2026-12-15

Added Node tests that load source (not `dist`) for the six workspaces at 0.00% in `baseline-2026-12-11.md`: memory, notifications, mcp-oauth, learning, editor, and the existing messaging test.

- `packages/memory/test/`: recall, write policy, memory service with a fake storage port, SQLite storage and migration.
- `packages/notifications/test/service.test.ts`: service rules over a fake store, clock and channels.
- `packages/mcp-oauth/test/sqlite.test.ts`: vault adapter against the host schema with a fake sealer and keyring.
- `packages/editor/test/word-extensions.test.ts`: page constants and attribute helpers.
- `features/learning/src/testing/*.test.ts` and `src/adapters/service.test.ts`: policy, gate, model pick, reply parsing, and the ledger service over in-memory SQLite. The first CI round rejected the core test files for importing `node:test` from the core layer, so they were moved to the testing layer; the old `src/core/*.test.ts` paths are empty modules that should be deleted (no shell here to remove them).
- `features/messaging-notify/test/messaging.test.mjs`: imports the package's source-first entries instead of `../dist`.

No production code changed. Nothing was run: this checkout has no shell and no `node_modules`, so tests, typecheck, lint and coverage were not executed. Cloud CI should run `pnpm run coverage` to confirm each workspace is above 0%.
