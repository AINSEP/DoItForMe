# Jini request for live Codex reply deltas

DIFM uses `@jini-ai/*` 0.7.4. The Codex event adapter in `@jini-ai/agent-runtime` emits assistant `text_delta` from completed `agent_message` items. This limits a host to displaying completed messages or commentary chunks, even when the turn contains several tool calls. The deployed adapter processes MCP tool start and result frames separately.

Please expose incremental assistant text when the Codex runtime supplies it. If `codex exec --json` only reports completed assistant messages, consider using the Codex app-server stream for its assistant message deltas. Preserve message ordering around tool calls, and reconcile the completed message with previously emitted text so the terminal frame does not repeat it. Include a terminal failure when a child exits before reporting a result.

DIFM renders received text and tool steps immediately through AG-UI, keeps the persisted event log sanitized, and handles an idle stream or early exit. No Jini package changes are required for the DIFM workaround.
