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

## PR #32 CI follow-up

The strict rationale check failed because rewriting or moving the Calendar code changed three tracked comment blocks. The guard matches normalized blocks from the trusted base against maintained source at HEAD. It exempts files deleted outright, such as the fake provider, but not comments dropped from surviving files. The bridge helper now carries its original explanation. The surviving plugin toggle and demo loop carry their original rationale, labeled to distinguish the old provider from the local implementation. No guard, baseline, or fake provider was added or changed in this follow-up.

The recurrence case targets the local Calendar rather than Google. A turn-level zero-approval check rejects a prompt before any decision is sent. The case still checks for a reply about recurrence, no Cedar review event, and unchanged persisted Calendar rows. Both outcome checks read `difm_calendar_events` in the per-case database and fail if the table is missing.

`pnpm run check:quick` passed. Full gates and the recurrence eval were not run locally.
