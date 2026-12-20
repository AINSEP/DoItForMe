# Jini 0.7.36 follow-up

All 119 direct Jini declarations across 23 workspace manifests resolve to 0.7.36, including UI. Both installs passed with pnpm 10.33.2. File Processor declares jsdom `>=26 <30`, and the install no longer reports the jsdom peer warning.

DIFM uses Jini's default trace connection, which validates the schema before enabling WAL. The unchanged newer-schema fixture passed, including its byte-for-byte comparison and structured failure assertion. The trace, MCP, and FileDrop checks passed all 27 focused tests. The other trace fixtures use a read-only SQLite handle for timeline inspection and the shared kernel API for transaction checks.

Sealed OAuth adoption is scoped to PR #140. PR #184 records the full-suite and coverage comparisons against the 0.7.35 head.
