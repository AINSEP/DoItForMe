# Codex job: the AI ends on the result page, and tests check it does

Owner, 2026-12-06: when the AI finishes work from the side panel, it should take the user to the page that shows the result.

## 0. Use Jini's page tools; delete DIFM's own copies (owner, 2026-12-06)
- Jini already ships the general tools for moving around, navigating and filling in pages. DIFM's installed `@jini-ai/agentic` 0.7.4 has:
  - `./core`: `page-navigation`, `page-driver`, `page-executor`, `page-capabilities`, `page-navigate-error`
  - `./dom`, `./dom/admin-page-tools`
- Move DIFM's AI navigation and page context onto them. Tovu's wiring is the reference:
  - `Tovu/apps/admin/src/lib/agent-pages.ts`
  - `Tovu/apps/site-chat/src/visitor-page-control.ts`
  - `Tovu/apps/website/src/assistant/frontend-control-capabilities.ts`
- Delete DIFM code that duplicates Jini: the app-only parts of `commands/navigation.ts` and `get_page_context`. Keep only DIFM's page list and ports.
- Keep the AI's tool IDs working, or update guidance, parity and evals in the same change.
- If Jini lacks something DIFM needs, write it in `development/jini-gaps-show-the-result.md`. Don't build an app-only copy, and don't edit Jini.
  - Examples: selecting an item, or a desktop (Electron) driver.

## 1. App behaviour
- `navigation.open` already exists (`apps/desktop/src/main/commands/navigation.ts`). This is a guidance gap, not a missing tool. After step 0 it comes from Jini.
- Add turn guidance (`desktop-agent-turn-policy.ts`): when a request creates or changes something the user can see on a page, the last step is to open that page and select or scroll to the item.
  - Examples: a to-do, an event, a deck, a doc, a playbook, a file.
  - Skip this when the user said to stay where they are, or when the answer is chat only.
- One navigation at the end, not a page hop for every step.
- If `navigation.open` can't select an item, add a typed way to do it (open the page with an item ID).
  - Registry command plus a parity entry in `development/parity/route-tool-parity.json`.
- The reply says where the user now is ("Opened Calendar on the 4 pm handoff").

## 2. Tests (eval cases; do not run them)
- Add a check type `endsOn`: the last route the assistant navigated to matches the expected page and item. The runner already records routes with an `actor` (`evals/lib/checks.mjs`).
- Add `endsOn` to the existing cross cases where the result lives on a page.
- One case where the user says "stay here": the check fails if the assistant navigates at all.
- New cases where the AI must drive the app the way a user would:
  - Navigate between at least 3 pages in one request.
  - Fill and save form fields:
    - a settings field
    - an event's time and title
    - a to-do's due date
    - a contact or playbook field
  - Each case checks the saved data, not only the reply.
  - Use the AI's command and form tools. Never use test-only shortcuts or approval bypasses.

## Rules
- Read AGENTS.md. IRON RULE.
- Do NOT run evals, journeys, test suites or browser hand-checks, and don't download browsers.
- Run `npm run gates`.
- Commit with explicit `git add`. Write a short report in `development/show-the-result-2026-12-06.md`.

## 3. Also: turn-1 tool count
Jenzi found that its AINSEP browser MCP is attached as its own server, which may load about 50 tool schemas on turn 1. DIFM allows `mcp__ainsep-browser__*` directly (`desktop-agent-turn-policy.ts` ~193; `main/ainsep/service.ts`).
- Count the tools each engine (Claude Code, Codex, agy) sees on turn 1, from engine config only.
- If AINSEP or anything else loads full schemas, route it through the search_tools/describe_tool catalog. Keep AINSEP the only browser path.
- Add a gate test that fails if the turn-1 tool count goes over a set limit.
