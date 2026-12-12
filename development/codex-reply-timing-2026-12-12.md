# Codex reply timing on 0de64c4a

Offline reproduction with the published @jini-ai/agent-runtime 0.7.12 Codex
event-stream parser. No CLI session or provider request was made.

Start with createCodexStreamState() in state.codex. Feed handleCodexEvent
one agent_message item at 50 ms intervals. Send item.started, item.updated
with all but seven characters, repeat that update, update with the full text,
then send item.completed with the full text. Append each emitted text_delta
to rawReplyText and notify cooperative streamChatRun with an empty delta as
the desktop log does. Send a successful end with difmReply 250 ms after
item completion. Measure from start using performance.now().

| Synthetic input | First parser text | First visible text | Finish |
| --- | ---: | ---: | ---: |
| Short reply. | 203 ms | 457 ms | 458 ms |
| 15 copies of “Safe words ” followed by a labeled fixture token | 201 ms | 363 ms | 453 ms |

Only item.completed produced text. The long reply showed 121 characters
before turn end. The short one stayed inside the 64-character safety margin.
Visible output matched final text and excluded the split token. In a separate
app replay, repeated cumulative text flushed once before tool_use. A canceled
end after a split token produced no secret or further output after 200 ms.

Root: The runtime dispatches item.updated only to the todo handler. It emits
whole agent messages on item.completed, which can precede turn completion.
No incremental message reached the app. Stop here and revisit upstream if
the CLI offers partial messages. Actual CLI frame timing remains unverified.
