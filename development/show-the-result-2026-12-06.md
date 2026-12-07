# Show the result · 2026-12-06

DIFM routes in-app navigation through Jini and keeps the existing `navigation.open` and `get_page_context` command IDs. The assistant is directed to select the saved result once at the end of the turn and tell the user where it left them. It skips navigation for chat-only requests and explicit requests to stay put. The renderer exposes reviewed settings, Calendar, To-do and Office form controls through Jini's DOM driver. Persisted Calendar, task and Office edits use the existing typed commands and approval boundaries.

AINSEP is the only live browser path for assistant chat. Its companion is now a run-scoped Jini catalog source. The engine starts with no browser schemas and uses `search_tools` and `describe_tool` as needed. The isolated eval browser fixture still uses `tab.*` and never connects to AINSEP.

| Engine | Jini bridge | DIFM direct | Browser direct | Total |
| --- | ---: | ---: | ---: | ---: |
| Claude Code | 13 | 8 | 0 | 21 |
| Codex | 14 | 8 | 0 | 22 |
| agy | 14 | 8 | 0 | 22 |

The configuration-only gate caps turn-one MCP schemas at 24 per engine. Codex and agy include one message-relay schema. CLI/model-native counts are not available from this config.

Added `endsOn` checks to the cross-workflow scenarios and five new cases for a three-page itinerary, form saves, and staying on the original page. The checks use persisted data and the last assistant route, independently of the assistant's reply.

`npm run gates` passed, including route parity (588 entries), the MCP budget, i18n, lint, type checking, build and the playbook fixture check. Static syntax and diff checks passed. Evals, journeys, test suites, browser hand-checks and browser downloads were not run.
