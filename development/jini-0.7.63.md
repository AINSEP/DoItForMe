# Jini 0.7.63

- All 140 workspace dependency pins use 0.7.63 from the public npm registry. The release required no app API adaptation. Diagnostics reports 0.7.63. The desktop observability tab style override was already on main and still applies. There are no package-manager patches or dependency overrides for Jini to remove.
- The desktop chat run tests send seven shell requests through the app's policy, executor and approval wiring using both live CLI protocol fixtures. `git log --oneline`, `cd x && ls`, `mkdir x`, `npm run build` and `node script.js` pass without a card. `rm file` and `rm -r dir` each raise one deletion card and are declined by the fixture. All 30 tests in the run-kind suite passed.
- The built-in Approval cards tab in `@jini-ai/chat/react` takes a host's `ChatApprovalCardsPort` through the `approvalCards` prop. `@jini-ai/core/settings` exports the user settings contract, defaults and reader. This tab was also present in 0.7.62. The default category set includes access, so adoption would need to respect the app's narrower approval policy.
- JINI GAP: Export a typed way for the host to open an existing dialog by id with prefilled values. The inspected dialog components use component-level open state. The new `ToolItem.dialog` slot keeps a toolbar dialog mounted across overflow moves.
- JINI GAP: Provide an approval card for payment tools such as `wire_money` without annotations or a recognized payment name. For that input with an amount and currency, the published personal-tool classifier returned `confirmation: 'none'` and `spends: false`. A generic spending-card mechanism exists for recognized spending calls.

The protocol fixtures exercise card routing and the decisions returned to the CLI. A live desktop turn with an authenticated CLI and disposable files is needed to verify the rendered card and resulting filesystem behavior.

## Cloud verification

| Command | Result |
| --- | --- |
| `pnpm install --lockfile-only` and `pnpm install --frozen-lockfile` | Passed with the pinned package manager and the public npm registry. |
| `pnpm run check:quick` | Passed before each push. |
| `pnpm exec jini-host-checks ci-workflow`, `node development/scripts/check-react-hooks.mjs`, `pnpm run build:workspaces`, `pnpm run gates`, and `pnpm run guards:fixtures` | Passed. The React hook ratchet found zero new findings. |
| `xvfb-run -a pnpm run tool-coverage` | Failed one stopped-chat assertion. All 565 executable tools were covered, with zero gaps across 86 capability claims. |
| `pnpm test` | Passed all 2,121 tests. |
| `xvfb-run -a pnpm run coverage` | Passed all instrumented tests and all floors. Lines 48.03%, branches 77.23%, functions 57.57%. |
| `pnpm --filter difm-desktop run package --linux --dir --publish never -c.linux.executableName=difm-smoke`, the archive dependency check, and the boot check under `xvfb-run` | Passed. The unpacked desktop app started and stayed up. |

The standalone stopped-chat test failed on both the upgrade and main with 0.7.62. Its next engine prompt included text from the stopped turn. The same test passed under coverage. The focused CLI run-kind suite also ran against 0.7.62 and reproduced the ten false cards across the two protocol fixtures.

The pinned browser install returned HTTP 403. Browser checks used the installed Cloud Chromium 156 through the test override and a task-local browser cache. The privileged system-dependency bootstrap was unavailable, so the headless checks used a user-local Xvfb and the system media binary. Type checks and TypeScript builds used tsrs. Lint used Oxlint.
