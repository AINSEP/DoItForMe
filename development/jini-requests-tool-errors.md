# Jini requests from the tool-errors pass

December 2, 2026, branch `claude/tool-errors`, on `@jini-ai/*` 0.7.4. Nothing in `@jini-ai/*` was edited.

## 1. Group repeated identical tool rows

The owner saw one reply with "Used 24 tools · 6 failed", made up mostly of identical "Search Commands" rows. The rows would be easier to read as one "Search Commands ×6" row that expands to the six calls.

DIFM can't do this itself:
- `@jini-ai/chat`'s `ToolCallGroup` builds its rows from `collapseToolCalls` and `toolRowsForDisplay` in `react/tool-call-display.js`. Both are internal, and neither takes a host hook.
- The tool renderer registry (`react/tool-renderer-registry`) renders one row at a time, so a host renderer can't merge neighbouring rows.

Request: in `ToolCallGroup`, merge consecutive rows that have the same `toolIdentity` into one row labelled `{name} ×{n}`, with a failed count when some failed (`×6 · 2 failed`). Expanding the row shows each call's input and output. Alternatively, export a `groupToolRows` option on `ChatPane` that a host can turn on.

## 2. `check_messages` answers HTTP 404 on every Codex turn

This is still open (see `jini-requests-design-canvas.md`): `listenForBridge` doesn't mount `messageRelayRoutes`. DIFM now shows the 404 as a note ("No mid-run messages to deliver…") instead of a failed row, in `apps/desktop/src/main/run-activity.ts` (`isMissingRelay`). The Activity log still records the call as failed. Please mount the route, or stop registering `check_messages` when the host has no claim route. DIFM can then drop the workaround.

## 3. Refused-argument errors hide the reason

`describeToolCallDetail` swaps any error that starts with `invalid arguments for ` for a fixed sentence ("This step did not run because the assistant sent details the tool could not use…"). The owner can't see which argument was wrong. DIFM now stores every error with an `Error: ` prefix, which sidesteps the swap, so its rows show the real message. That depends on the prefix check staying as it is.

Request: keep the plain sentence, and add the first line of the original diagnostic below it, or behind a "Details" toggle.
