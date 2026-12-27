# Full CLI access: typed turns in tool coverage

The learning case in tool coverage is the only turn marked as typed, so the only one that gets Full CLI access.

## Causes

1. The turn added the whole login-shell environment, `PATH` included. That replaced the path the app found its CLI on. Fixed in the turn policy (app).
2. The synthetic CLI only modelled a one-shot run. A typed turn is a live session: the CLI must list `--name` and `--replay-user-messages` in `-p --help`, accept `initialize` and `mcp_set_servers`, and echo the user message. Fixed in the fixture. CLI access stays on.

Claude Code 2.1.358 does all of these (checked against a local fake API, no login), so this failure does not apply to a current Claude Code on Linux. Codex was not run.

## Open

JINI GAP: a typed Claude Code turn with approval ports fails with "Native approval requires a working tool hook" when no live session can start. From reading `@jini-ai` 0.7.57, not run: on Windows the Claude adapter creates no runtime temp directory and the live launcher requires one. A Claude Code without the two flags above would fail the same way.
