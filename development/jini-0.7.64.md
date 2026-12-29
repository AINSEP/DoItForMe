# Jini 0.7.64

All 140 workspace pins and their lockfile resolutions use the public npm release. The desktop observability tab override still applies because the published styles continue to scroll the main tab row and do not supply the app's secondary-row spacing. No Jini package-manager patches or overrides were present. The new publication registration requirements are for tools this app does not register.

## Published capabilities

- The chat package still exports the **Approval cards** tab in `ChatSettingsDialog` through the `approvalCards` prop and its `ChatApprovalCardsPort`. The settings contract, defaults, and reader are exported from `@jini-ai/core/settings`. This was already documented on main for 0.7.63. Adoption would need to respect the app's narrower policy because the defaults also enable access changes.
- JINI GAP: Negotiate gzip or Brotli for in-memory generated HTML while retaining `Cache-Control: no-store`. The file response API in `@jini-ai/http-kit/node-bridge` negotiates precompressed files. The published `captureHtmlResponse` API buffers bytes for a host transform and provides no encoding negotiation. The browser-load report on main documents the same gap for 0.7.63.

## Approval behavior

The CLI approval adapter requests a card for `table_operation` with `{"operation":"delete","id":"row-1"}`, `generate_media` with `{"prompt":"A blue square"}`, and `send_message` with `{"recipient":"test-recipient","body":"Hello"}`. A read using a delete filter, an ordinary row edit, and sitemap generation proceed directly.

The upstream classifier also requests a deletion card for these synthetic tool calls. Both were card-free in 0.7.63.

- `table_operation` with `{"operation":"cancel","id":"row-1"}` when cancellation does not delete the row.
- `table_operation` with `{"operation":"remove_permission","id":"row-1"}` when the operation changes access only.

An access card for `grant_access` with `{"role":"editor"}` was observed in both releases. These are classifier probes using synthetic tool names and inputs. Actual connector catalogs and argument shapes depend on the active connection.

The provider fixture captures the actual second model request. It verifies that the complete UUID reaches the assistant with the adjacent test payment card masked. The CLI tests exercise the same app adapter used to open cards and assert which calls reach the card port. A live turn would verify what the configured assistant sends through a real connector and whether that connector performs the approved action.
