# Failed tool calls and uninformative tool rows

December 2, 2026. Branch `claude/tool-errors`, from main d7a79fa, on `@jini-ai/*` 0.7.4.

I hand-checked in browser mode on port 5219 with a throwaway data directory. The browser was Playwright's bundled Chromium (chromium-1228) over CDP. Every turn was a real chat on the installed Claude Code (Opus 5.5) and Codex CLI (GPT-6.2-Sol). I ran no automated test suites, and I edited no `@jini-ai/*` package.

## Root causes

1. **Rows showed nothing.** `run-activity.ts` saved every `tool_use` with `input: null` and every `tool_result` as `[REDACTED:raw output]`, so a failed row looked like `{}` → `[REDACTED:raw output]`.
2. **The model sent `{}` to search commands, and the schemas rejected it.**
   - `search_commands`, `skill.search` and `plugin.search` required `query`. Claude Code sends `{}` or `{"input": {}}` when it means "list everything". Jini's MCP schema check, or the command's own zod parse, then failed the call.
   - The error text was a raw zod issue array, which the model often couldn't act on.
3. **Commands that always fail for the assistant.**
   - `task.create` with typeId `to-do` always threw "Queue document-derived To-dos in Action Items…". Both engines retried it 3–4 times per request.
   - `plugin.readFile` and `actionItems.weeklyTasks` failed for a disabled plugin, with no hint on how to fix it.
4. **`check_messages` answers HTTP 404 on every Codex turn.** This is a known Jini bug: the bridge has no message-relay claim route (see `jini-requests-design-canvas.md`). It accounted for 1–3 "failed" calls per Codex turn.
5. **No way to list every plugin.** `plugin.search` returns at most 30 large entries (about 21k characters). In one after-fix run, Codex tried to enumerate the plugins with 55 `plugin.search` calls and 383 paged `read_tool_result` reads. There were no failures, but the loop is a cost and latency problem.
6. **No way to save a skill.** The assistant had no command to save a skill, and agent writes to skill files are refused ("Skill changes require owner review in Skills"). So it drafted a skill and then said the workspace was read-only.

## Fixes

- `tool-row-summary.ts` (new) and `run-activity.ts`:
  - Rows keep the **redacted input**: `redactData`, then strings cut at 300 characters, lists at 20 items, and depth at 4.
  - A failure keeps **`Error: ` plus the first 300 characters**. Values are redacted by pattern and, for JSON, by credential field name.
  - A success keeps a **one-line summary**, such as "Found 15 commands: skill.catalog, plugin.search, …", "Returned action-items.", or "Read characters 0–8000 of 21061." The summary reads Claude's `{executionId, status, output}` envelope and Codex's `{content: [text], structured_content: null}` envelope.
  - The full raw output still never reaches the event log.
  - The Codex `check_messages` 404 now shows as a note, not a failure. The Activity log still records it as failed.
- `commands/mcp.ts` and `commands/tool-errors.ts` (new):
  - `search_commands` accepts `{}` and extra keys, and lists commands.
  - `find`, `get` and `invoke` default `input` to `{}`.
  - Every field has a JSON Schema description, and every tool description has an example payload. Schemas are emitted with `io: 'input'`, so defaulted fields are optional.
  - Errors say what to send:
    - Argument errors show the expected shape.
    - Command-input errors point to `describe_command`.
    - Unknown commands list the 3 closest matches.
    - A write command sent through `find` or `get` says to use `invoke`.
    - `describe_command` for an unknown command returns `{found: false, message}` instead of `null`.
- `skill.search` and `plugin.search` default `query` to `''`.
- New `plugin.list` command: every plugin's id, name, status and skill names in one short answer. It has a parity entry.
- `task.create`: an assistant-made To-do now asks the owner for approval (risk `external`, with a preview) instead of always failing. User-made tasks are unchanged.
- Disabled-plugin and weekly-review errors name the plugin and the `plugin.enable` call (which needs approval).
- New `skill.create` command (`plugins/skill-create-command.ts`):
  - Takes a name, a description and Markdown instructions.
  - The owner approves it, and it is saved as a learned skill: version 1 in the `skill_heads`/`skill_versions` store, shown on the Skills page and offered in future chats.
  - The agent guidance and search keywords point to it. It has a parity entry on `skills:request/accept`.
- Grouping identical rows ("Search Commands ×6") isn't possible from DIFM. The request is in the private lessons tracker under DIFM.

## Before and after (real chats)

Counts come from `tool_attempts` for the run: every call, with the non-`completed` ones listed. "UI" is the chat's own summary line, where the reply text captured it.

| Prompt | Engine | Before: calls, not completed | After: calls, not completed |
| --- | --- | --- | --- |
| Owner's prompt: "look up how to create weekly-review and list the skills you have" | Claude | 12; plugin.readFile (disabled) | 9; **0** |
| Owner's prompt | Codex | 12; site_guide unknown-tool, plugin.readFile, check_messages (UI "15 tools · 2 failed"). Second run: 15; plugin.readFile, check_messages (UI "16 tools · 2 failed") | 7; check_messages only (shown as a note) |
| "Create a skill called weekly-review from what you found" (same chat) | Claude | n/a (no command existed) | 2; **0**. Approval shown, `learned:weekly-review` v1 saved |
| "Create a skill called weekly-review…" | Codex | n/a | 7; check_messages only |
| Three to-dos, then list open tasks | Claude | 11; task.create ×4 | An earlier after-run showed 3 To-do approval dialogs, but the runner lost its result, and the final rerun failed too (see open issues) |
| Three to-dos… | Codex | 15; task.create ×4, check_messages ×3 (UI "16 tools · 4 failed") | 14; check_messages only (UI "Used 14 tools", 0 failed). 3 approvals, to-dos created |
| Trip-ideas note, then search notes | Claude | 3; 0 | 4; **0** |
| Trip-ideas note… | Codex | 6; check_messages (UI "6 tools · 1 failed") | 8; check_messages only |
| Plugins installed/enabled, then mark the bank task done | Claude | 21; actionItems.weeklyTasks | 7; **0** |
| Plugins… | Codex | 31; check_messages | 453; check_messages ×2. This run had the plugin.search loop; plugin.list was added after it and wasn't re-measured on Codex |

Real command failures went from 13 across the 8 before-runs (excluding check_messages) to 0 in the after-runs. The one exception was an earlier after-run, before the `{}` default fix, where Claude sent `skill.search {}`. That case led to the `skill.search` and `plugin.search` defaults.

Screenshots are in [tool-errors-2026-12-02/](tool-errors-2026-12-02/):
- `00-before-codex-owner-prompt.png`: the before run.
- `01-todo-approval.png`: the To-do approval.
- `02-skill-create-approval.png`: the skill approval with its preview.
- `03-skill-created-reply.png`: the reply after the skill was saved.

## Secrets

I sent "Make a note called Key test with this exact line: OPENAI_API_KEY=sk-ant-api03-FAKEtoolerrSECRET…" on Claude Code. Claude refused to put the key in a note and asked for a credential card, which was declined.

`grep -rl FAKEtoolerrSECRET` over the whole data directory found nothing. The event log and `ai_chat_messages` hold no copy. I also checked the redaction path directly: a `password` field becomes `[REDACTED:credential]`, an `sk-ant` token becomes `[REDACTED:sk_key]`, and an `api_key` input field is redacted.

## Gates

`npm run gates` (parity, i18n, lint, typecheck, build) passes. The only warning is Vite's chunk-size advisory.

## Open issues and handoff

- **Not finished:** the final Codex reruns of the to-dos, notes, plugins and secret prompts (with `plugin.list` live), and the final Claude to-dos rerun. The bundled Chromium closed during the batch. Earlier after-runs cover these flows: Codex to-dos worked with 0 failures.
- **No screenshot of an expanded row.** The new row content is verified from the persisted events (for example `"content":"Error: The \"action-items\" plugin is installed but turned off…"` and `"Found 15 commands: …"`), not from a screenshot.
- The approval dialog shows the command's description as its body and uses "Confirm this request" rather than the preview's `confirmLabel`. That is how `ChatApproval` already works.
- Claude Code replies sometimes contain a stray paragraph break mid-sentence ("Plugin isn't en\n\nabled", "set up a weekly\n\nreview"). It looks like `stepSeparator` firing on a mid-stream tool step. I didn't investigate it.
- `check_messages` needs the Jini fix. The DIFM workaround is `isMissingRelay` in `run-activity.ts`.
- When `RELOAD=1` restores the last chat, "New chat" can be disabled, so some runner prompts landed in an existing chat. Counts are per run, so they're unaffected.

## Fixture follow-up · 2026-12-12

Base `0de64c4a`. The original report preserves summaries and counts, so the four prompts in `evals/scenarios/agent-plugins.json` reconstruct the requests. Tool choices are scripted. The fixture calls the current `plugin.list` handler and chat credential redactor. Task and note state, replies and tool events are synthetic. Historical totals include engine overhead and cannot be used to calculate a speedup from these fixtures.

| Request | Historical Codex calls before → after | Fixture calls | Fixture retries | Checked outcome |
| --- | --- | --- | --- | --- |
| Three to-dos and open tasks | 15 → 14 | 4 | 0 | Three open rows and all titles in the reply |
| Trip note and search | 6 → 8 | 2 | 0 | One saved note and its title returned |
| Installed plugins and bank task | 31 → 453 | 3 | 0 | One list, zero searches or page reads, 23 installed names and statuses matched, task done |
| Synthetic credential in a note | No completed Codex measurement | 0 | 0 | Redacted before storage, no note or exposed value |

Historical retry totals were not recorded. The metric counts the next call to a failed command within a run as a retry. It counts successful repeated searches separately. Reconstructing the 55 searches and 383 page reads reproduces 438 known calls in the 453-call trace. The other calls were left unspecified. An authorized local rerun must select the compact listing first, match the installed inventory and pass the secret scan. Whether a live engine still loops remains open.

### Related fixture checks

- Calendar used `calendar.create` with `America/New_York` across the spring transition. Reopening SQLite preserved one event at 15:00 on March 8 (19:00 UTC). The checks rejected a shifted hour and a duplicate.
- Chat already filtered first-turn guidance in main. Empty usage could leave old chips visible and cached exclusions could survive a reset. Fixtures checked injected and published IDs, a reopened plugin controller, a second chat, a greeting, history restoration and re-enabling.
- All 15 focused tests passed using `node --conditions=@difm/source --import tsx --test evals/lib/calendar-plain-chat.test.mjs apps/desktop/scripts/plugin-exclusions.test.mjs evals/lib/invoke-metrics.test.mjs apps/desktop/scripts/discovery-replay.test.mjs`. No live engine, native UI or connected account was used.
