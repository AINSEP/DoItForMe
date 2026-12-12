# Incident access and trace privacy

The desktop host requires both an unpackaged app and `DIFM_AI_TRACE=1` to start the SQLite writer. The browser development host requires the same flag. The incident commands read the reporter's local history. Only a tracing session can add correlations from its bounded in-memory index. An existing trace database never enables tracing.

Settings → Privacy controls both `diagnostics.errors.list` and `diagnostics.errors.get`. The default is on. The AI can read `aiErrorDetails` through `settings.get`. Changes through `settings.set` require approval in either direction. The disabled commands return `DIFM_ERROR_DETAILS_OFF` without creating an incident. Changing the switch does not erase local history or change tracing.

The reporter accepts registered tool names, known step labels and a fixed set of error classes. For other incidents the summary uses the operation as the step, null for an unknown tool and a fixed cause description. The ordinary log contains no correlation IDs.

## Verification

- Hand-checked the compiled registry against throwaway data with packaged mode enabled. Declining either change preserved the prior state. Approving the opt-out blocked list and lookup. Approving the opt-in restored both. Unknown tool labels, free-form step text, prompt text, arguments and run IDs were absent from the summaries.
- Checked an unpackaged flagged session against the SQLite row. The trace and span IDs matched. Reopening the same profile in packaged mode with the flag returned neither ID.
- Opened Settings → Privacy on a fresh browser profile at localhost port 5291. The switch started on, saved off and remained off after reload once preferences loaded. No trace database appeared.
- Added registry and trace regression cases in `apps/desktop/src/main/composition/diagnostics/incidents.test.ts`. No live engine, signed desktop installer or owner account was used.

## Chat checks for a configured desktop

1. “Can you read recent error details? Show the most recent incident and explain which tool and step failed.”
2. “Turn off AI access to error details.” Decline once, then approve on a second request. Request the list and look up the previous ERR ID. Both should explain the setting.
3. “Turn access back on.” Confirm the approval request and repeat the lookup.

## Initial checks

The gates run passed parity, transport, tool checks, typechecking, desktop and web builds, and feature conformance. The renderer guard flagged a duplicate preference save. After consolidating the save and using the existing display-change subscription, `pnpm run check:quick`, `pnpm run guards`, `pnpm run playbook:check` and separate renderer and scripts TypeScript checks passed. The guard base was the initial checkout at `386a4552`. No baseline changes were made.

## Jini 0.7.16 follow-up

The development host now uses the published SQLite provider. Set `DIFM_AI_TRACE=1` before starting an unpackaged host. Set `DIFM_AI_TRACE_SCENARIO` and `DIFM_AI_TRACE_COMMIT` for reproducible run tags. The defaults are `dev` and the GitHub SHA or `unknown`. For readback, run `NODE_NO_WARNINGS=1 node <plugin-dir>/trace-run.mjs <user-data>/trace.sqlite --incident ERR-…` using the directory containing the exported manifest.

- Checked the npm latest tag for each package. All 109 pins matched. Each of the 27 packages had one package entry and one snapshot. Frozen installation passed.
- All 31 targeted tests passed across incidents, traces, app data, approval, command surface, turn policy and desktop runtime. Tests covered tampered bytes, tagged synthetic run events, secret redaction, missing IDs and CLI readback.
- In compiled packaged mode, both flag states left a pre-existing sentinel file untouched. A Node resolution hook observed no trace provider or session import.
- The full suite is left to CI. No signed installer, real account or live model was exercised.
- `pnpm run check:quick`, `pnpm run gates` and `pnpm run guards:fixtures` passed against main at `9af91bbd` after preserving the legacy store and MCP isolation rationale. No guard exceptions were added.

## MCP refusal codes after rebase

Reproduced the missing code in the live chat history coverage case. MCP text comes from the refusal message alone. The bridge now shares the dispatcher's formatter and retains the structured code. Incident reads still use the redacted projection.

- All 14 command surface and incident tests passed, including a new check of both MCP representations.
- `pnpm run check:quick` and `DIFM_GUARD_BASE=origin/main pnpm run guards` passed against `f36364fe`.
- `pnpm run tool-coverage` passed locally with headless system Chromium. All 451 executable tools were covered, 149 unavailable and zero failures. The separate demo report flagged shared-tab inspection.
