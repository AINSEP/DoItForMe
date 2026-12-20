# Jini 0.7.34 upgrade

The base is `origin/main` at `cd0d9514`. All 119 dependency declarations across 23 manifests now pin 0.7.34. npm publishes 0.7.34 for all 27 directly referenced Jini packages. The regular and frozen installs completed with pnpm 10.33.2.

Jini #362 removes caller metadata filtering. DIFM now uses the same application tool IDs across tool-capable chat profiles and authorizes the Jini MCP namespace for task, scheduled, paired-message and phone turns. Browser availability, scope liveness and renderer-only commands still use their existing host checks. The app keeps explicit plugin disablement and the text-only OCR and skill learning jobs.

Jini #364 opts in to decisions on linked Jini approval cards. DIFM's switch also answers the workspace command approval queue and chat-specific selections through the originating run. The two mechanisms cover different card lifecycles, so DIFM keeps its opt-in switch and the existing off/on tests.

For #357, the trace composition calls `openSqliteTrace` with `loadPackagedProviderPlugins`. Jini owns shared provider initialization and disposal. DIFM passes its existing connection opener because the default Jini opener enables WAL before schema validation and changes the bytes of a trace database with a newer schema. The installed manifest path check, entry digest check and exact-secret options remain in use.

JINI GAP: Validate the trace schema before enabling WAL so unsupported SQLite trace files remain byte-for-byte intact.

The new tool profile test failed on the base with 0 passed and 1 failed. It passed after the change with 1 passed and 0 failed. Both installed SQLite trace contracts loaded in an in-memory smoke test.

The focused command, browser policy, approval and trace suites passed 28 tests on the base. Including the new regression, the before and after totals were 28 passed and 1 failed, then 29 passed and 0 failed. Using Jini's default SQLite opener produced 28 passes and failed the untouched newer-schema preservation test.

JINI GAP: Verify jsdom 29 compatibility in `@jini-ai/file-processor` and update the peer range if supported. Both 0.7.33 and 0.7.34 declare jsdom ^26.1.0, while DIFM resolves 29.1.1.
