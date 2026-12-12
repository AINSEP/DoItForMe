# Local AG-UI chat endpoint

The browser host binds IPv4 loopback only. Its AG-UI endpoint is `POST /__difm/ag-ui`, relative to the origin printed by `pnpm run dev`. Electron sends the same run input and events over its authenticated main-frame IPC bridge.

## Access

Open is the default. Any local client may connect without credentials. Both modes require the exact localhost Host and reject foreign origins and cross-site requests. Forwarding headers are ignored.

Choose **Settings → Local access** to lock the API. The browser uses an HttpOnly SameSite=Strict cookie. Native clients send `Authorization: Bearer <token>` without an Origin header. Copy the MCP token from browser Settings after each launch. Keep it out of logs and chat. A missing or stale credential returns 403.

## Start and follow a turn

Send `Content-Type: application/json` and a standard AG-UI `RunAgentInput`. DIFM’s browser sends `Accept: text/event-stream; agui=1`. External clients can also use plain `text/event-stream` on this dedicated route. Use a stable thread ID and a fresh run and message ID. IDs may contain ASCII letters, digits, underscores, and hyphens and are limited to 80 characters.

```json
{
  "threadId": "example-thread",
  "runId": "turn-1",
  "state": null,
  "messages": [{ "id": "user-1", "role": "user", "content": "Summarize this in one sentence." }],
  "tools": [],
  "context": [],
  "forwardedProps": { "agentId": "codex" }
}
```

DIFM persists the latest user message and assembles prior conversation context from `chats.db`. External thread records use a separate internal ID namespace. The server owns tool definitions. Optional launch fields in `forwardedProps` include `model` and `reasoning`. The built-in UI also supplies scoped Library `attachmentRefs` and an optional `activeViewId`.

A successful response has `Content-Type: text/event-stream` and JSON data frames. It emits `RUN_STARTED`, text and tool-call lifecycles, a run status `STATE_SNAPSHOT` and terminal `STATE_DELTA`, then `RUN_FINISHED` or `RUN_ERROR`. DIFM sends A2UI envelopes as `difm.ext.a2ui` custom events. `view.place` contains the A2UI component envelope for an editable View. `view.update` carries its persisted View ID and new revision. Other application events use the `difm.*` namespace.

## Reconnect, approve, or stop

Closing an SSE reader detaches it. To reattach within the same host process, post an empty `messages` array with the same `threadId`, the original logical run ID in `parentRunId`, and a fresh `runId`. The server replays the projection from the beginning and follows the current segment. Replace any partial transcript on the client before replay. Replay covers the active and most recently finished run. Completed and recovered history is stored independently in SQLite.

When a tool requires confirmation, `difm.approval` carries the review text and exact displayed arguments. A `RUN_FINISHED` with interrupt outcome closes the stream. Start a fresh segment with the same `threadId`, the interrupted segment's ID as `parentRunId`, empty `messages`, and `resume: [{ "interruptId": "...", "status": "resolved", "payload": "allow" }]`. Send `"deny"` to decline. Only the authenticated owner can redeem an unexpired interrupt, once. The server retains the original protected tool invocation and rechecks grants at dispatch.

After `expiresAtMs`, show **Run again** until `retryUntilMs` while the run is live. Send the same resume shape with `retryId` as the interrupt ID and `allow` to request a new confirmation. Only the new confirmation can authorize the action. Stopping the run discards the held invocation. Desktop cards use the same five-minute recovery window through `chat.retryApproval` and expose the expired card ID through `chat.pendingApproval`.

To cancel, send `POST /__difm/ag-ui/stop` with `{"runId":"turn-1"}` under the same authentication. Use the original logical run ID even after an approval. During a live segment, cancellation is reported by `RUN_ERROR` with code `abort`.
