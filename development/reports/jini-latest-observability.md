# Jini 0.7.54 and local observability

- Branch `feat/jini-latest-observability`, from `origin/main` at `3356c1a9`.
- Draft [pull request #351](https://github.com/AINSEP/DoItForMe/pull/351).
- Package upgrade `f95ac4cb`. Observability integration `0b88966f`. Verification fixes `ed956ba6`. This report's commit is the delivery head.

## Part 1. Package upgrade

Pinned every workspace `@jini-ai/*` dependency and lockfile resolution to 0.7.54. Passed the saved engine to the setup inventory's preferred-agent option and started its background model probe first. Removed the Word and PDF font-name rewrite after the existing export tests confirmed that Jini handles the original names. Updated the stale calendar entry in `development/jini-queued.json`. No Office install override or telemetry-reporter shim was present on the base.

The 0.7.51 diagnostics migration, HTML and slide overrides, Spanish upload error, and app-owned browser access policy were already on the base. The previous upgrade report records which optional changes applied. [Reporter](../../apps/desktop/src/main/composition/diagnostics/reporter.ts#L4) · [Memory write policy](../../packages/memory/src/write-policy.ts#L2) · [Overrides](../../pnpm-workspace.yaml#L21) · [Translation](../../features/notes-office/src/core/office-i18n.ts#L9) · [0.7.51 report](jini-0751-1224.md#part-2-host-changes)

The app already used restricted engine launches and selected an Antigravity bridge it owned. Its revisioned page-update command lives in views-design, so the Jini CMS route change does not apply. [Launch policy](../../apps/desktop/src/main/desktop-agent-turn-policy.ts#L195) · [Bridge selection](../../plugins/agent/antigravity/workspace-tools.mts#L96) · [Page update](../../features/views-design/src/tools/views/tools.ts#L190)

## Part 2. Local observability

Electron and the loopback host open Jini's local SQLite store through both documented `node:sqlite` hooks. Capture is metadata-only and export is off in the app. The app supplies the `app` label to the storage probe. The existing process memory reader, growth detector, incident summaries, and additional masking still run. Both hosts wait for the trace store to close. Startup spans, browser signals, and request and database timings feed the local trace.

Observability is reachable from the Administration sidebar. The screen uses the Jini stylesheet, a translated self-test icon, and the workspace confirmation dialog for clearing data. The browser routes require the workspace session and require a same-origin POST for write and ingest. The Electron bridge checks the app's trusted sender before dispatch. The assistant can navigate to the screen and use Jini's read, self-test, and clear tools through the typed command registry. Clear uses a human approval card. The assistant error-details setting also gates the new diagnostic tools.

## Part 3. Publisher trial checks

| Trial check | Result |
| --- | --- |
| Signed-out requests | **Passed.** The real loopback router refused signed-out root and error reads, clear, self-test, and browser ingest in both local access modes. The test also checked signed-in reads and rejected a write without the same-origin header. |
| Find a server error by ERR reference and mask a made-up email | **Passed.** Recorded a synthetic server error in the app's reporter, then found it through **Errors → Find by id** in the built page. The stored and displayed text omitted the original email. |
| Self-test | **Passed.** The store reported all four checks passed. Headless Chromium displayed the UI success, and the synthetic assistant scenario ran the same self-test and read its result. |
| Normal quit and forced quit | **Passed in browser mode.** A normal SIGTERM shutdown left zero records. A forced SIGKILL produced one `ended_unexpectedly` crash at the next launch and no duplicate on a second restart. |
| Count `logger.error` calls passing an error object without an ERR reference | **Passed.** The production source audit found zero of this form. The three sites matching `logger.error(...)` pass the already-redacted string from `redactError`. |
| Export to a test collector | **Passed in an isolated harness.** The explicit OTLP configuration delivered logs and traces to a local collector. The collector verified the synthetic bearer and the diagnostic log masked the made-up email. Production app export remains off. |
| Metadata-only capture | **Passed.** A synthetic model turn and tool call kept character counts in SQLite. Input and successful output text were null. |
| Electron SQLite compatibility | **Passed.** The exact Electron 45.8.2 binary ran the trace-store masking and self-test check in Node mode. |

## CI and focused verification

| Command | Result |
| --- | --- |
| `node development/scripts/check-react-hooks.mjs` | Passed |
| `node scripts/check-generic-placement.mjs` | Passed |
| `node scripts/check-jini-first-diff.mjs` | Passed |
| `node development/tool-coverage/allowlist.mjs` | Passed |
| `node --import tsx development/scripts/check-approval-freshness.mts` | Passed |
| `pnpm run parity` | Passed, 853 routes, IPC actions and dialogs, zero classification errors |
| `pnpm run transport:check` | Passed after including the checked native observability wire |
| `pnpm run tools:check` | Passed |
| `pnpm --filter difm-desktop run gates` | Passed, desktop typecheck and build |
| `pnpm --filter difm-desktop run build:web` | Passed |
| `pnpm run features:check` | Passed, 11 workspaces |
| `pnpm run guards` and `node development/scripts/check-guards.mjs` | Passed after using the renderer bridge and routing failures through the existing reporter |
| `pnpm run playbook:check` | Passed |
| `pnpm run guards:fixtures` | Passed |
| `pnpm run check:quick` | Passed before both implementation pushes and after the verification fixes |
| `pnpm install --lockfile-only --frozen-lockfile` | Passed with pnpm 10.33.2 |
| Focused Node test runs | Passed, 30 upgrade cases, 69 diagnostics and surrounding regressions, and 10 final route, masking and navigation cases |
| `pnpm test` | Passed on rerun with Chromium 156, 152 + 817 + 948 = 1,917 passed, 0 failed, 0 skipped |
| `xvfb-run -a pnpm run tool-coverage` | Both full runs executed 184 tests. Each exited nonzero at aggregation because the local shell lacked `DIFM_GUARD_BASE`. Each also had one scenario failure, described below. |
| `xvfb-run -a node --test development/tool-coverage/behavior-observability.test.mjs` | Passed after the scenario learned to read saved result pages |
| Coverage aggregation with `toolCoverage` and the trusted base | Passed after replaying the failed scenario. All 559 executable tools covered, 119 unavailable, 0 gaps in executable tool evidence, 0 coverage failures. |

The first full coverage run required an explicit clear-trace approval title. The full replay passed that approval check. Its only scenario failure was an observability read whose payload the MCP gateway saved for paging. The scenario now follows that gateway's saved-result link and checks the reassembled JSON. The focused replay passed. The final aggregation used the full replay's evidence plus the corrected scenario's evidence and the trusted `origin/main` base.

The pinned Playwright Chromium download returned HTTP 403 under Cloud's domain policy. The initial `pnpm test` run finished with 14 missing-browser failures. Browser reruns used the installed Chromium 156.0.8078.79. The tool-coverage command ran under Xvfb. The first tool-coverage run found a missing approval title for clear-trace. The command now supplies the title, consequence, and action label. The published Jini registration emits an advisory about the approval policy because the desktop command owns the card. The synthetic scenario exercised that card before deletion.

## What still needs a real run

Real AI runs were not run. They can verify actual provider timing and startup spans and how an assistant uses the observability tools during a normal investigation. An interactive Electron session was not run. It can verify the rendered desktop page and exercise native renderer or OS crashes. Long-running memory and storage growth alerts were not induced in a real workload. GitHub CI leaves this draft's jobs skipped by design.
