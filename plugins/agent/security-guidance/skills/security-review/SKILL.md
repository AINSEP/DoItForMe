---
name: security-review
description: Warn about common insecure patterns in successful file writes and inspect code or text on request.
---

Successful supported writes can return an advisory with rule IDs and a short remediation. Review the flagged code and explain any correction. The check is heuristic and the completed write remains in place.

For a manual check, call `security.inspect` via `execute_delegated_tool` with a `content` string of up to 24,000 characters. Use redacted samples. The tool returns rule IDs and guidance without quoting the match.

The owner can customize rules by editing the `rules.md` improvement in Agent Plugins.
