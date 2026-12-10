# evals

All hand-check and chat-test scripts MUST use `evals/lib/chat-check.mjs`.
No ad-hoc scratch scripts, no sleep loops, no waiting on process exit.
It owns approval-card clicks (MCP-UI iframes), per-turn timeouts, a hard watchdog and a browser shutdown that really exits.
Prove it works with `node evals/lib/chat-check.selftest.mjs` (no engine needed).
Use ports other than 5176 and a throwaway data folder.
