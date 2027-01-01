# Duplicate code fixes (2027-01-01)

Seven reviewed findings, each checked again on current `main` before any change. The pull request body has the full table and check results.

- **Feed watches.** Both saved kinds now use `features/tasks/src/adapters/schedule/feed-watch.ts`. Posts seen before the update are carried over, so the first check reports only newer posts. Edited posts are still reported for schedule editor watches.
- **Error text.** Voice settings, spoken replies, workspace backups, Learning, Library, scans, MCP servers and key sign-in now use `operationError`.
- **Sign-in sessions.** Web and bundled MCP servers share one session helper.
- **Plugin servers.** Email, Home Assistant and Weather declare their tools in `tools.mjs`. The bundler joins them to `apps/desktop/src/plugin-hosts/serve-tools.mjs`, which uses `createMcpToolServer` from `@jini-ai/mcp`.
- **Skill changes.** The review screen uses `fileDiff` from `@jini-ai/ui`.

## Left as they are

- **Gmail server.** JINI GAP: `createMcpToolServer` does not pass a call's request metadata to the tool. Gmail needs it for the Library files a person approved.
- **Live reply redaction.** JINI GAP: `createStreamingRedactor` either streams without the label and header rules, or holds the whole reply and masks everything after `maxHold`. The app needs both streaming and the full rules.
- **Goal follow-ups.** JINI GAP: `createGoalEngine` has one `blocked` state. The app stores and shows why a goal stopped, keeps evidence for each check, records late results and offers a manual check.
