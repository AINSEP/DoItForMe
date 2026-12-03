# Jini request: mount the run message claim route in the host bridge

Found while tracing the "1 failed" tool in the Codex Design turn (2026-12-02).

The failed call was `mcp__jini__check_messages`. For engines without stream-json stdin (Codex), `@jini-ai/daemon`
`supportsMessageRelay` gives the run a message-relay nonce, so `@jini-ai/mcp` registers `check_messages` and asks the
model to call it between steps. The tool POSTs to `/api/runs/:runId/messages/claim`. That route comes from
`messageRelayRoutes` (`@jini-ai/daemon/http`), but `listenForBridge` in `@jini-ai/daemon/host/bridge.js` mounts only
`toolCatalogRoutes` and `delegatedToolRoutes`. The claim request is answered 404 and the tool returns an error, which the
chat shows as "N tools · 1 failed". (`prependRunUserMessages` swallows the same 404 for every other tool result, so
mid-run messages never reach Codex either.)

A host cannot mount it itself: `messageRelayRoutes` needs the host's `agentExecutor.claimUserMessages` and run credentials,
and `AssistantBridgeAppPort` exposes neither.

Please mount `messageRelayRoutes({ agentExecutor, runScopedCallers: credentials })` in `listenForBridge` (next to
`delegatedToolRoutes`), or stop registering `check_messages` when the host has no claim route.

DIFM workaround: none needed. The failure costs one tool call per turn, and Codex continues.
