# Jini 0.7.64

All 140 workspace pins and their lockfile resolutions use the public npm release. The desktop observability tab override still applies because the published styles continue to scroll the main tab row and do not supply the app's secondary-row spacing. No Jini package-manager patches or overrides were present. The new publication registration requirements are for tools this app does not register.

## Published capabilities

- The chat package still exports the **Approval cards** tab in `ChatSettingsDialog` through the `approvalCards` prop and its `ChatApprovalCardsPort`. The settings contract, defaults, and reader are exported from `@jini-ai/core/settings`. This was already documented on main for 0.7.63. Adoption would need to respect the app's narrower policy because the defaults also enable access changes.
- JINI GAP: Negotiate gzip or Brotli for in-memory generated HTML while retaining `Cache-Control: no-store`. The file response API in `@jini-ai/http-kit/node-bridge` negotiates precompressed files. Version 0.7.64 serves file-backed HTML without a compressed variant, including when an admitted gzip sibling exists. The published `captureHtmlResponse` API buffers bytes for a host transform and provides no encoding negotiation. The browser-load report on main documents the same gap for 0.7.63.

## Approval behavior

The CLI approval adapter requests a card for `table_operation` with `{"operation":"delete","id":"row-1"}`, `generate_media` with `{"prompt":"A blue square"}`, and `send_message` with `{"recipient":"test-recipient","body":"Hello"}`. A read using a delete filter, an ordinary row edit, and sitemap generation proceed directly.

The upstream classifier also requests a deletion card for these synthetic tool calls. Both were card-free in 0.7.63.

- `table_operation` with `{"operation":"cancel","id":"row-1"}` when cancellation does not delete the row.
- `table_operation` with `{"operation":"remove_permission","id":"row-1"}` when the operation changes access only.

The release detects ordinary wire-payment names as spending. The external integration adapter preserves the existing federation card route for wire payments so the command registry does not open a second card. The existing host matcher still covers namespaced aliases the classifier can miss, such as `get:wire_money`.

An access card for `grant_access` with `{"role":"editor"}` was observed in both releases. These are classifier probes using synthetic tool names and inputs. Actual connector catalogs and argument shapes depend on the active connection.

The provider fixture captures the actual second model request. It verifies that the complete UUID reaches the assistant with the adjacent test payment card masked. The CLI tests exercise the same app adapter used to open cards and assert which calls reach the card port. A live turn would verify what the configured assistant sends through a real connector and whether that connector performs the approved action.

## Cloud verification

| Command | Result |
| --- | --- |
| `pnpm install --lockfile-only` and `pnpm install --frozen-lockfile` | Passed with the pinned package manager and public npm registry. |
| `pnpm run check:quick`, `pnpm exec jini-host-checks ci-workflow`, `node development/scripts/check-react-hooks.mjs`, `pnpm run build:workspaces`, `pnpm run gates`, and `pnpm run guards:fixtures` | Passed. The gates also passed on the approval routing fix in a clean checkout. |
| `pnpm test` | Final full run passed 2,314 of 2,317 tests. The HTML gzip, workbook typing, and paired-channel checks failed. |
| `xvfb-run -a pnpm run tool-coverage` | Failed. It recorded evidence for 111 of 566 executable tools and no capability gaps across 86 claims. The 478 failures comprised 455 tools without evidence and 23 suites that failed to start their fixture hosts within 45 seconds. A disposable startup probe reached readiness in about 50 seconds under concurrent load. Both synthetic CLI resume checks passed when retried with fewer concurrent jobs. |
| `xvfb-run -a pnpm run coverage` | All floors passed across 2,032 files. Lines 48.79% (floor 47.8%), branches 77.43% (floor 77.1%), and functions 58.13% (floor 57.4%). The run exited 1 on the HTML gzip and workbook typing assertions. The instrumented built-host suites and paired-channel test passed. |
| `pnpm --filter difm-desktop run package --linux --dir --publish never -c.linux.executableName=difm-smoke` and `node development/scripts/check-asar-deps.mjs` | Passed. The Linux package contains its declared runtime dependencies. |
| `xvfb-run -a node development/scripts/boot-packaged-app.mjs` | Passed at the standard 60-second deadline with fewer concurrent jobs. Two earlier standard attempts timed out. A separate 180-second diagnostic also proved that the packaged window opened and stayed up. |

The first full test run caught two wire-payment approval failures. Both passed unchanged after routing those calls through federation. Learning navigation failed initially and passed in isolation and in the second full run. The HTML gzip assertion fails because the release serves the plain HTML file. The workbook typing check did not receive the typed value on the second full run. The paired-channel check failed at different points in the full runs. The final full run expected a typed error classification and received the generic plugin failure. Workbook typing and the paired-channel test both passed on focused serial retries.

The privileged headless setup was unavailable and the pinned browser download returned HTTP 403. The checks used the installed browser and media binary with a task-local virtual display. Type checks and TypeScript builds used tsrs. Lint used Oxlint.
