# Chat hang on PR #412 (Jini 0.7.64)

## Result

A test fixture bug in this app, exposed by one timeout change in Jini.

1. `development/tool-coverage/fixture-engine.mjs` handled one turn, then `break`. In Node 24 that does not stop stdin, so the process stayed alive and stopped answering.
2. The app reuses a live CLI when the launch digest is unchanged. The only input that changed between turns was the system prompt, through `Current workspace time: … HH:MM:SS`. Two turns in the same clock second reuse the process. This is why it happened in about half the runs.
3. The reused process never answers `control_request mcp_set_servers`.
4. Jini 0.7.63 gave up after 15 s and started a fresh CLI, so tests passed about 15 s late. Jini 0.7.64 waits `SETUP_TIMEOUT_MS` = 120 s, so the 20 s waits fail. With the unfixed engine and a temporary 150 s wait (not committed), the jump test passed after 126.7 s.

Waiting call: `ClaudeStreamJsonSession.control`, `@jini-ai/agent-runtime` 0.7.64, `dist/defs/claude/live-chat-session.js`, called from `acceptPolicy` and `bind` in the same file, from `tryReuse` in `@jini-ai/daemon` 0.7.64 `dist/agent-executor/live-chat/registry.js`. Its caller is this app's `launchChatTurn` (`apps/desktop/src/main/chat-ipc.ts`), through Jini's `startTurn`.

Fix: the engine keeps one session and answers every turn until stdin closes. `fixture-engine.test.mjs` fails without it (`The engine sent no control_response frame.`).

## 5 Whys

1. Why did the reply never show? The turn waited for `mcp_set_servers` to be accepted (pending-promise stacks, `ClaudeStreamJsonSession.control`).
2. Why was there no answer? The request went to the previous turn's engine, alive until the test ended (`hung-file-run2/engine.jsonl`: last line is `SIGTERM` for that pid).
3. Why did that engine not answer? `fixture-engine.mjs` left its read loop after one turn.
4. Why only sometimes? Reuse needs an identical system prompt, and the prompt carries the time to the second (`systemPromptOverlay` was the only digest input that differed).
5. Why only on 0.7.64? The 15 s timeout and retry had hidden it on 0.7.63.

Root: the synthetic engine did not follow the live-session protocol of the CLI it stands in for. Layer: app (test fixture).

## Runs

Serial, `xvfb-run -a`, frozen lockfile, `build:web`. `run-summary.txt` has every run.

| Configuration | words + jump: pass / hang | review + jump: pass / hang | whole file: pass / hang |
|---|---|---|---|
| 0.7.64, #412 as is | 7 / 1 | 6 / 2 | 4 / 4 |
| 0.7.63, same tree | 8 / 0 (4 stalled ~15 s) | 8 / 0 (1 stalled) | 8 / 0 (7 stalled) |
| 0.7.64, all #412 app changes reverted | not run | not run | 3 / 5 |
| 0.7.64, fixed, with reuse logging | not run | not run | 8 / 0 |
| 0.7.64, fixed, final tree | 8 / 0 | 8 / 0 | 8 / 0 |

For 0.7.63 the package.json pins and `pnpm-lock.yaml` matched main. It installed, built and started with no code change.

Versions: Ubuntu 24.04.5, Linux 6.18.44, Node 24.24.0, pnpm 10.33.2, playwright-core 1.65.2, Chromium 159.0.8154.112. CI installs Chromium 159.0.8154.6; that download is blocked here.

Logs are trimmed: long strings cut, tokens removed, ports masked. The capture code is in commit `afe43dc6`. The load hook that logged the reuse decision was added for those runs only and is in the same commit.

## Seen, not changed

- A real turn almost never starts in the same second as the previous one, so the timestamp in the system prompt likely makes the app restart the CLI on every turn. Check this separately: it costs startup time.
- With Jini 0.7.64 a live CLI that stops answering costs the person 120 s before the retry. It was 15 s.
