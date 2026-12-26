# Connectors and Integrations split

Branch `feat/connectors-split`, based on `origin/main` at `d44a2359`. [Draft pull request against main](https://github.com/AINSEP/DoItForMe/pull/353).
 The implementation head checked by CI commands was `64c06deee05ca4dea59881c3497af2835d672123`.

## Changes and base evidence

1. **MCP list error.** The original External MCP fallback had already been addressed in `ac5c7fb0`. External MCP displays the bridge error and offers Retry. The installed-connectors list still used Jini's generic text. It now uses Jini's `errorText` callback to show the bridge error code and masked message in the same alert with Jini's existing Retry action. A regression supplies a failing read with a synthetic credential-shaped value, checks that the code and reason are visible and the value is masked, and retries successfully. The original backend incident's cause was not reproduced. The base already reports malformed saved source rows with `DIFM_MCP_SOURCE_UNREADABLE`. [External MCP error and retry](../../features/extensions/src/react/ExternalMcpPanel.tsx#L158) · [Installed-connectors error copy](../../features/extensions/src/react/Connectors.tsx#L81) · [Masked failure regression](../../features/extensions/src/testing/ConnectorsPage.test.tsx#L10) · [Saved row error](../../apps/desktop/src/main/composition/diagnostics/catalog.ts#L34)
2. **Navigation and existing records.** Already split on the base. Add-ons lists Skills, Connectors, then Integrations. External MCP and Always allow are on Connectors, and old Integrations links to those tabs redirect. Added one test that seeds the existing SQLite tables and reads the server's ID, URL, saved vault reference, catalog timestamp and grant through the connector list with no reconnect. The existing vault test also opens a legacy sealed OAuth grant in place. [Navigation](../../packages/contracts/src/nav/panels.ts#L98) · [Connector tabs](../../features/extensions/src/react/Connectors.tsx#L17) · [Old link redirect](../../features/extensions/src/react/Integrations.tsx#L8) · [Saved data regression](../../apps/desktop/src/main/external-mcp-catalog.test.ts#L83) · [Sealed OAuth regression](../../apps/desktop/src/main/composition/bridges/vault-mcp.test.ts#L36)
3. **Add connector and assistant commands.** Already on the base. Jini 0.7.54 supplies the React page, Add connector dialog, marketplace, installer port types, pasted URL listing, and public registry client. That client builds the search and cursor query, validates the response and normalizes listings. DIFM binds it to host fetch and the app's curated directory. DIFM's installer adapter and command registry own the existing SQLite records and credential references, workspace routing, approval cards, Trash behavior, browser sign-in handoff, connection lifecycle and granted-tool execution. Jini also offers `find_connector`, `connect_connector`, `list_connectors`, and a hosted federation installer. This app binds the Jini UI and catalog to its existing command registry so the same saved server IDs, grants, review cards and Trash behavior apply in both the UI and chat. The assistant can search with `connector.search`, add, remove, start sign-in, and grant or revoke access with the existing `integration.*` commands. Access changes use human approval, credential values are entered through the human UI, and the assistant can list and call granted tools after connection. [Jini dependency](../../features/extensions/package.json#L48) · [Registry adapter](../../features/extensions/src/adapters/connector-search.ts#L18) · [Installer adapter](../../features/extensions/src/react/connector-ports.ts#L89) · [Assistant commands](../../features/extensions/src/tools/integrations.ts#L27) · [Granted calls](../../features/extensions/src/tools/external-mcp.ts#L169) · [Agent behavior scenario](../tool-coverage/behavior-g.test.mjs#L971)
4. **Configurable entries and tabs.** Linear and Notion were already defined as data in the connector directory config. Add a row there with an ID, title, publisher, description and HTTPS MCP URL to ship another entry. Tabs and their text now also come from data. Add a row to `connectorContentTabs` or `integrationContentTabs` with a unique URL slug (at most 24 characters within that page), label, title, and optional hint. The existing words for MCP Server and Webhooks serve as examples. The renderer, assistant navigation and parity inventory consume the same tab IDs. These are source configuration edits that take effect after a build. In a running app, Add connector accepts a pasted server URL. [Connector entries](../../features/extensions/src/core/connector-entries.ts#L5) · [Tab config](../../packages/contracts/src/nav/add-on-tabs.ts#L1) · [Navigation context](../../packages/contracts/src/workspace-context.ts#L35) · [Config content regression](../../apps/desktop/src/renderer/page-tabs.test.tsx#L83)

Jini check: Used `@jini-ai/connectors/catalog`, `@jini-ai/connectors/react` and its CSS, and the existing workspace tab controls. Jini's tab API takes a render function. Its connector folder reads server definitions. DIFM's source tab configuration supplies the plain-text content and the shared application route IDs.

## Verification

- `git fetch origin main` and `git switch -c feat/connectors-split origin/main` succeeded. Each changed part passed `pnpm run check:quick` before its push.
- `corepack pnpm install --frozen-lockfile` passed with pnpm 10.33.2 after enabling the managed proxy for Node fetch. The first attempt failed to resolve the npm registry. `pnpm run build:workspaces` passed. The initial focused renderer run needed those workspace outputs.
- Focused `node --test` runs passed for `ConnectorsPage.test.tsx` and `ExternalMcpPanel.test.ts` (11 tests), for the catalog, MCP vault, sidebar, and page tab files (30 tests), and for the connector search, connector ports and Add connector dialog files (10 tests). The final focused runs repeated the connector page, search and ports tests and checked the dialog, page tabs, settings route and navigation link files (71 tests).
- A synthetic registry response verified query forwarding, cursor paging and HTTPS result normalization. A Chromium smoke run against the built web host showed both curated entries in Add connector, the Always allow tab, and the Webhooks tab's configured content. Both checks used isolated fixtures.
- `pnpm exec playwright-core install chromium` could not download the pinned browser because the Cloud proxy returned HTTP 403. Browser checks used the installed Debian Chromium 156 with Playwright, and tool coverage used Debian Xvfb. The repository's test commands and assertions ran as written.

| CI command | Result |
| --- | --- |
| `node development/scripts/check-react-hooks.mjs` | Passed. Zero new findings. |
| `node scripts/check-generic-placement.mjs` | Passed. |
| `node scripts/check-jini-first-diff.mjs` | Passed. |
| `node development/tool-coverage/allowlist.mjs` | Passed. |
| `node --import tsx development/scripts/check-approval-freshness.mts` | Passed. |
| `pnpm run parity` | Passed. 853 routes, IPC actions and dialogs with zero classification errors. |
| `pnpm run transport:check` | Passed. |
| `pnpm run tools:check` | Passed. |
| `pnpm --filter difm-desktop run gates` | Passed. Typecheck and build completed. |
| `pnpm --filter difm-desktop run build:web` | Passed. |
| `pnpm run features:check` | Passed. |
| `pnpm run guards` | Passed. |
| `pnpm run playbook:check` | Passed. |
| `pnpm run guards:fixtures` | Passed. |
| `pnpm test` | Passed. 1,921 tests with zero failures and zero skips. |
| `xvfb-run -a pnpm run tool-coverage` | Passed. 562 of 562 executable tools covered, 118 catalog entries unavailable, zero failures and zero demo capability gaps. |
| `node development/scripts/check-guards.mjs` | Passed before the report push. |
| `git diff --check` | Passed. |

## What needs a real run

The Cloud proxy refused the live public registry connection with a 403 on the HTTPS tunnel. Real registry results and pagination need a network that can reach the public registry. A real workspace with a person completing Linear or Notion sign-in is needed to establish the provider's OAuth handoff, granted scopes, refresh and subsequent assistant tool use. No real provider sign-in was attempted. The synthetic profile read confirms storage compatibility. Diagnosing the original backend incident still requires a reproduction or its error reference.
