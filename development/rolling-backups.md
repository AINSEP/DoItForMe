# Rolling workspace backups

The archive writer already used SQLite online backup into staging and streamed file contents. The existing registry exposed both schedule operations. Legacy archives lack an origin marker, so retention leaves them untouched. The monthly target is 30 days.

## Verification

- Built workspace dependencies with `pnpm run build:workspaces`.
- Ran `node --conditions=@difm/source --import tsx --test features/admin/src/adapters/backups/*.test.ts`. All nine tests passed, including live WAL writes followed by restore and integrity checks, failed capture, manual and encrypted copies, idle and power conditions, schedule persistence and agent registry access.
- Ran `pnpm run check:quick` for changed files. Lint and type checks passed.
- Did not exercise physical battery transitions, the settings UI, real AI engines or the full suite.
