# Chat text split around tool groups (December 2, 2026)

Branch `claude/chat-split`. Fixes assistant text that was cut mid-sentence by a tool group ("Used 4 tools") and glued to the next message with no space ("…desktop size.Added Desktop landing page…").

## Root cause

1. **The tool group was shown before the text in front of it.** DIFM streams reply text from a raw buffer with a lag: `replyPreview` holds back the last 64 characters and cuts at a space, on a 160 ms timer (`chat-run-stream.ts`, `redaction.ts`). Tool events were sent to the AG-UI stream straight away (`deliverAgentEvent`). With Codex, a whole commentary message arrives just before its tool call, so only the first part of the sentence had been published when the tool group opened. The rest of the sentence came in as a new text message after the group.
2. **Messages were joined with nothing between them.** `run-activity.ts` added every `text_delta` to one buffer. Jini's Codex parser puts no break between `agent_message` items when a tool call comes between them, and only a single `\n` when no tool does. Claude Code text blocks after a tool also start with no break. The live delta, the saved `content` and the `difmReply` fallback all came from that buffer, so text stayed glued live and after a reload.

## Fix

- `run-activity.ts`: after a `tool_use`, `a2ui` or `mcp-ui` payload, the next text starts with a blank line (a Markdown paragraph break). This is the same rule `@jini-ai/chat` uses for saved content (`ASSISTANT_STEP_SEPARATOR`). Codex sends each `agent_message` whole, so each Codex message is also separated by a paragraph break.
- `chat-run-stream.ts`: before a tool or card event is delivered, the timer is cleared and all buffered text is published with the full redaction pass (the same pass used at the end of the reply). A tool group now opens only after the message in front of it is complete. The timer logic moved into a `createLivePreview` helper to stay within the lint size limit.
- No Jini code was edited. See `jini-requests-chat-split.md`.

## Gates

`npm run gates` (parity, i18n, eslint, all tsc projects, build): **pass**. No automated test suites were run.

## Hand check

The browser-mode host ran on port 5205 with a throwaway data directory. The browser was Playwright's bundled Chromium (chromium-1228). All runs used real engines.

| # | Surface | Engine | Prompt | Streaming | After reload | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Main Chat | Codex 6.2 Sol | Create a to-do called Test split, list to-dos, count them | 9 tools (1 failed). Each sentence appeared whole, with a paragraph break between messages. The tool group sat between whole paragraphs. | Same paragraphs, final answer once, no glued sentences | Pass |
| 2 | Main Chat | Claude Code (Opus 5.5) | Same | 7 tools (2 failed). Messages stayed whole with paragraph breaks. | Same | Pass |
| 3 | Docs dock | Codex 6.2 Sol | Create doc "Split check" with two sentences | 8 tools, clean | Not reloaded (run 4 covers reload) | Pass |
| 4 | Docs dock | Codex 6.2 Sol | Create doc "Split check two" with two sentences | 11 tools (1 failed), clean | Same paragraphs, final answer once | Pass |
| 5 | Docs dock | Claude Code (Opus 5.5) | Create doc "Split check three" with two sentences | 7 tools, clean | Same paragraphs, final answer once | Pass |

The saved `content` in `chats.db` has `\n\n` between every message, and no sentence is glued to the next (no `.I`, `.A` or `.C` joins). Midway through a message, streaming can briefly show a partial line such as "I'll read the". That is normal word-by-word growth, and the rest of the message is published before the next tool group opens.

Screenshots are in [chat-split-2026-12-02/](chat-split-2026-12-02/):
`01–03` main Chat with Codex (streaming, done, after reload), `04–06` main Chat with Claude Code, `07–09` Docs dock with Codex, `10–11` Docs dock with Claude Code.

## Open issues

- After a reload, tool groups are not shown, because DIFM saves only text, surfaces and the status notice. Tool rows are not saved. This was true before this change. The text keeps its paragraph breaks.
- While streaming, Jini's chat view merges every tool call of the turn into one "Used N tools" group, placed after the first text step. Later messages follow it in order. It never sits inside a sentence, but it is not repeated between each step.
- Not related to this fix: `task.create` refused a manual to-do with "Queue document-derived To-dos in Action Items for user approval". Both engines therefore reported 0 to-dos and could not create "Test split".
