# Jini 0.7.64 typed chat measurement

The hang did not reproduce in any of the 24 runs on Jini 0.7.64. Both copies used `origin/main` at `af7eaa4aaefb5a317ee76309e92b7c44e350c829`. Copy A used its original Jini 0.7.63 lockfile. Copy B updated all 34 resolved Jini packages to 0.7.64 with the pinned pnpm 10.33.2. The non-Jini package resolutions matched, and both copies passed `pnpm --filter difm-desktop run build:web` before testing. Copy B required no build accommodations or app changes.

| Copy | Pair or file | Runs | Passed | Wall time in seconds by repetition |
| --- | --- | ---: | ---: | --- |
| A · 0.7.63 | `words typed\|jump button` | 8 | 8 | 20, 18, 18, 18, 17, 20, 18, 19 |
| A · 0.7.63 | `review card\|jump button` | 8 | 8 | 17, 16, 16, 18, 27, 20, 20, 17 |
| A · 0.7.63 | Whole file | 8 | 8 | 38, 22, 21, 24, 23, 24, 26, 21 |
| B · 0.7.64 | `words typed\|jump button` | 8 | 8 | 21, 22, 20, 18, 21, 18, 19, 18 |
| B · 0.7.64 | `review card\|jump button` | 8 | 8 | 18, 16, 17, 17, 18, 18, 17, 17 |
| B · 0.7.64 | Whole file | 8 | 8 | 23, 23, 22, 23, 24, 22, 24, 28 |

Each repetition ran `node --disable-warning=ExperimentalWarning --test development/tool-coverage/chat-card-replies.test.mjs` in a fresh process, with the listed name filter for pair runs. Runs were serial on one otherwise idle Linux Cloud machine, using Node 24.22.3, the synthetic Claude engine, and the fixture's headless Chromium mode (system Chromium 156.0.8078.79). Xvfb was unavailable. All expected subtests ran and passed. The fixtures kept their existing timeouts.

**First failing run, pending call, and Jini package or file** — None observed. There were no failure events to report. AG-UI, engine frame, and daemon trace capture and single-package downgrades were conditional on a hang and were not run. The measurement covered the built browser host on the specified main commit. Packaged Electron, real providers and external tools, and the older PR base were outside the measured configuration.

## PR #412 diff review

The following are untested differences from the [PR #412 diff](https://github.com/AINSEP/DoItForMe/pull/412/files). Its app changes and branch were never used for the experiment.

- `features/extensions/src/tools/external-mcp.ts` and `features/extensions/src/core/approval-cards.ts` route recognized wire-payment calls through the federation card without also requiring a command-registry card. This changes which approval promise a turn waits on if it invokes one of those tools.
- `apps/desktop/src/main/fast-api-executor.ts` and `plugins/agent/fast-api/executor.mts` add card-number redaction to text sent through the Fast API provider. This changes follow-up provider input on that route. The synthetic Claude CLI fixture uses a different executor.
- `apps/desktop/src/main/composition/diagnostics/reporter.ts` updates the Jini version label in diagnostics. The inspected diff shows no changes to typed submission, the AG-UI transport, or the synthetic CLI fixture.
