# Paragraph breaks in the middle of a sentence

December 2, 2026. Branch `claude/para-break`, from `claude/tool-errors` (27d2712), on `@jini-ai/*` 0.7.4.

I hand-checked in browser mode on port 5219 with a throwaway data directory. The browser was Playwright's bundled Chromium (chromium-1228) over CDP. I ran 4 real chats: 2 before the fix (1 Codex, 1 Claude Code, Opus 5.5) and 2 after it (1 per engine). While reproducing, the build had a temporary debug dump of every run event and AG-UI frame. I removed it before committing. I ran no automated test suites and edited no `@jini-ai/*` package.

## Root cause

There are two causes. The first one corrupts the saved reply; the second only affects the live pane.

1. **Saved text (`run-activity.ts`, `stepSeparator`).** A tool call sets `run.step`, and the next text should start with a paragraph break and clear the flag. But the function returned early when the reply had no text yet (`!run.text`), so it never cleared the flag.
   - When a reply **opens with a tool call** (common for follow-up turns), the step stayed set through the reply's first text chunk. The separator then went in front of the **second** chunk.
   - Claude Code streams arbitrary pieces ("I", "Your to-do list is still emp"), so the break landed inside a sentence or a word. This matches the owner's "I" / "need each screen's HTML" and "isn't en" / "abled".
   - Codex sends each `agent_message` whole, and DIFM already adds a separator between Codex messages, so Codex text wasn't split this way.
2. **Live pane only (`chat-run-stream.ts`, live preview).** The preview holds back the last 64 characters of the text, and it released all of them only before a tool call or card. But `@jini-ai/chat` also starts a new paragraph at `usage`, at `thinking`/`running` status and at reasoning.
   - When the preview had already released part of the final message, the `usage` event at the end of the run came before the held-back tail. The pane then showed the tail as a separate paragraph, split at a space.
   - This went away on reload, because the saved text was right.

## Fix

- `run-activity.ts`: the first text after a step always clears the step, even when it is the reply's first text. A separator is added only when the reply already has text. Joining chunks inside one message is now plain concatenation, so it's lossless.
- `chat-run-stream.ts`: before any event that ends the text in the pane, the stream releases all buffered text. That covers a tool call or card, a thinking delta, `usage`, and a `thinking`/`running` status. It uses `@jini-ai/chat`'s own `isAssistantStepBoundary` and `translateRunAgentPayload`, so DIFM and the pane apply the same rule. A repeat release with no new text is skipped, which matters because thinking deltas come one by one.
- Old saved chats are not migrated.

## Before and after (real chats)

The prompt in both after-fix runs was: "Check my to-dos again, then write me a six-sentence plan for a calm evening based on what you find." The before run used the same prompt with "productive afternoon".

| Engine | Before | After |
| --- | --- | --- |
| Claude Code | Saved and shown as `Your to-do list is still emp⏎⏎ty, so this plan is general…`. The first two `text_delta` chunks were `'Your to-do list is still emp'` and `'ty, so this plan…'`, and the separator went between them. | `Your to-do list is still empty, so here's a general plan for a calm evening. Start by…` in one paragraph, both saved and live. The whole message was released before the `usage` frame. |
| Codex | First run: no split. Two whole messages, separated correctly. | `I'll check your to-dos again…plan.⏎⏎Your to-do list is still empty, so give yourself the evening off…`. The break falls only at the message boundary around the 6 tool calls. The final message was released whole before `usage`. |

Screenshots are in [para-break-2026-12-02/](para-break-2026-12-02/):
- `01-before-claude.png`: the split reply.
- `02-after-claude.png`: the old broken reply above the new, correct one.
- `03-after-codex.png`: the Codex run.

## Not covered

- **Antigravity (agy)** wasn't checked. It isn't in `wholeMessageAgents`, so it follows the streamed-delta path, the same one as Claude.
- **A boundary that arrives mid-message.** A tool card or `usage` that arrives in the middle of a message (none was seen) would still split there, both in the pane and in the saved text, because nothing in Jini's events marks where a message ends. I added this to `jini-requests-chat-split.md`.

## Gates

`npm run gates` passed (parity, i18n check, typecheck with lint, build).
