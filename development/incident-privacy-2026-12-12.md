# Incident access and trace privacy

The desktop host requires both an unpackaged app and `DIFM_AI_TRACE=1` to start the SQLite writer. The browser development host requires the same flag. The incident commands read the reporter's local history. Only a tracing session can add correlations from its bounded in-memory index. An existing trace database never enables tracing.

Settings → Privacy controls both `diagnostics.errors.list` and `diagnostics.errors.get`. The default is on. The AI can read `aiErrorDetails` through `settings.get`. Changes through `settings.set` require approval in either direction. The disabled commands return `DIFM_ERROR_DETAILS_OFF` without creating an incident. Changing the switch does not erase local history or change tracing.

The reporter accepts registered tool names, known step labels and a fixed set of error classes. For other incidents the summary uses the operation as the step, null for an unknown tool and a fixed cause description. The ordinary log contains no correlation IDs.

## Verification

- Hand-checked the compiled registry against throwaway data with packaged mode enabled. Declining either change preserved the prior state. Approving the opt-out blocked list and lookup. Approving the opt-in restored both. Unknown tool labels, free-form step text, prompt text, arguments and run IDs were absent from the summaries.
- Checked an unpackaged flagged session against the SQLite row. The trace and span IDs matched. Reopening the same profile in packaged mode with the flag returned neither ID.
- Opened Settings → Privacy on a fresh browser profile at localhost port 5291. The switch started on, saved off and remained off after reload once preferences loaded. No trace database appeared.
- Added registry and trace regression cases in `apps/desktop/src/main/composition/diagnostics/incidents.test.ts`. Repository instructions exclude running automated suites in Cloud. No live engine, signed desktop installer or owner account was used.

## Chat checks for a configured desktop

1. “Can you read recent error details? Show the most recent incident and explain which tool and step failed.”
2. “Turn off AI access to error details.” Decline once, then approve on a second request. Request the list and look up the previous ERR ID. Both should explain the setting.
3. “Turn access back on.” Confirm the approval request and repeat the lookup.

## Checks

The gates run passed parity, transport, tool checks, typechecking, desktop and web builds, and feature conformance. The renderer guard flagged a duplicate preference save. After consolidating the save and using the existing display-change subscription, `pnpm run check:quick`, `pnpm run guards`, `pnpm run playbook:check` and separate renderer and scripts TypeScript checks passed. The guard base was the initial checkout at `386a4552`. No baseline changes were made.
