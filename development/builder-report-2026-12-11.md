# Local Calendar eval migration

Migrated 12 of the 18 cases to the bundled Calendar. Fixtures create or edit events through the app's Calendar bridge. Outcome checks read the app's persisted `difm_calendar_events` rows, and the job-application cases capture an occupied slot before the first prompt so “unchanged” cannot pass against an empty fixture. The recurrence cases still check that the app does not quietly create or move individual events in place of a series.

Six cases are explicitly skipped. The three Google Calendar approval cases need a write approval card, which local reversible writes do not produce. The slow-read, reload, and Stop cases need an observably pending Calendar read, which the local store cannot simulate. The demo's Calendar denial case is skipped for the same approval reason. Demo seeding, browser workflow checks, and journeys now use the local Calendar too.

## Five whys

1. The evals checked missing or unchanged events because they read the retired fixture file.
2. The fixture file stopped reflecting app actions when the app switched to the bundled Calendar.
3. The bundled Calendar registers its own commands and writes to `difm_calendar_events`, not the Google provider.
4. The harness still loaded the old fixture and treated a missing file as an empty calendar, so negative checks could pass without a live Calendar.
5. The provider removal did not migrate all of the harness scenarios and their readback.

**Root + Layer** The eval harness retained a disconnected provider after Calendar became local.

## Verification

`pnpm run check:quick` passed after restoring missing generated workspace declarations to the worktree. No app, evals, journeys, tests, or full gates were run. Removed five obsolete boundary allowances. The fixture deletion did not make any error-ratchet allowances stale.
