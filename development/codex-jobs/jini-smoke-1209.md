# Job: headed real-chat smoke of the Jini 0.7.11 command surface (owner-watched)

Base: main at a533cb1a (the Jini 0.7.11 cutover). Branch: codex/jini-smoke. Work only in your own copy.

The owner asked for this run and will WATCH it. It must be HEADED, with real visible app windows. This is the only local job on the Mac. Do not start it if `uptime` load is 10 or more.

## Do
1. `pnpm install --frozen-lockfile` if node_modules is missing.
2. Add ONE scenario file, `evals/scenarios/jini-surface-smoke.json`. Copy the format of `evals/scenarios/demo-script-*.json` (read one first). Include these cases, each in BOTH Main Chat and the side panel (dock):
   - **search:** "Search for the command that reorders Files above Tasks in the sidebar. Tell me the command ID and don't change anything." Check: `search_tools` was called, the reply names `sidebar.move`, and the sidebar order is unchanged.
   - **describe:** "Describe sidebar.move. Show me how its example identifies a page and a position. Don't change anything." Check: `describe_tool` was called with id `sidebar.move`, and nothing changed.
   - **create:** "Create a note titled Jini surface smoke check with the text Created by the new gateway. Tell me the returned note ID." Check: `execute_delegated_tool` ran `note.create` with an `input` object, exactly ONE new note with that title exists, and the reply contains its ID.
   Use the existing SQL/tool-call check helpers. Don't invent new harness features unless a check is impossible without one.
3. Run it HEADED with the real Codex engine (GPT-6.2 Sol; set it via the app's engine/model setting if it has one):
   `pnpm run evals --engine codex --judge codex --headed --keep-open --case <the jini-surface-smoke case ids> --port 5241 --data-root <a new mktemp -d dir>`
   - Never use port 5176 or the owner's userData.
   - Use bundled Chromium only, never Google Chrome.app.
   - Run each case once (no --repeat).
4. Write `development/evals/2026-12-09-jini-smoke.md`: a pass/fail table, the actual tool calls for each case, the reply text, the time taken, and screenshots if the harness saves them.
5. For every failure, do the 5 Whys with evidence (log line, tool call, file:line) down to `Root + Layer` (app, Jini or template). File a DIFM bug in the private lessons tracker (agents on the owner’s machine have its path). Do NOT fix app code in this job; report only.
6. Commit the scenario and report with explicit `git add` on codex/jini-smoke, and push only that branch. Leave the app windows open at the end (--keep-open) so the owner can look.

## Don't
- Don't edit Jini (`@jini-ai/*`), and don't run gates, the full test suites, journeys or other eval suites.
- Don't click OS permission prompts, and don't type passwords or keys.
- Never commit a real database.
