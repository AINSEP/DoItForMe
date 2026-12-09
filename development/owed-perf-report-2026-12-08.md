# Owed performance work — December 8, 2026

This covers #112 desktop chat freeze, #110 Codex startup, and #107 dev live reload. Start `1355b9090f4eaa40ad80fe82e6674c3475eff716`, guard base `f2b33165`. Implementation `58676bc8601712b2ee2dd135d92478b99ba7ff6f`. Evidence below uses line numbers at the start revision.

## #112 — Desktop and chat freezes

The owner's freeze was not reproduced on their profile. These are ranked code paths, not a diagnosis of that specific incident.

| Rank | Before | Change or interpretation |
| --- | --- | --- |
| 1 | `features/chat/src/adapters/chat-run-stream.ts:86–101`, `features/chat/src/adapters/chat-ag-ui-turn.ts:53–68`, `apps/desktop/src/main/composition/transport/chat.ts:57–62`. A burst projects and broadcasts events synchronously, then Electron clones and sends each frame. Renderer observers also receive the burst. | Interactive runs now yield after at most 64 events or an 8 ms work budget, preserving ordering and the terminal write. Small bursts deliver immediately. Calls already inside one slow callback cannot be preempted. |
| 2 | `apps/desktop/src/main/chat-ipc.ts:60–74`, `features/chat/src/adapters/chat-database.ts:70–77`. Sending or opening a chat reads the stored history, decodes its cards, upgrades them and recursively scrubs credentials. The promise around the read does not move SQLite or JSON work off the thread. | Yield between messages in the history upgrade and credential-scrub loop. Keep all messages and cards, with no new history limit. Large individual rows and underlying synchronous SQLite/JSON work remain candidates for further profiling. |
| 3 | `apps/desktop/src/main/composition/transport/chat.ts:59`, `features/chat/src/react/chat-transport.ts:247`. Large individual tool/card frames can be expensive to clone and render even once. | Cadence is bounded on the live engine path, but no payload limit or renderer scheduling contract changed. Replay on reattach can still fan out synchronously. |
| 4 | `apps/desktop/src/main/composition/diagnostics/local-log.ts:13,25–26`. Synchronous diagnostics reads and atomic writes can be slow on a busy filesystem. | Keep the bounded, synchronous incident log because fatal incidents must survive exit. |
| 5 | `apps/desktop/src/main/chat-ipc.ts:163,285–286`. Slow engine or runtime startup can leave chat waiting, but these awaits alone do not block Electron's event loop. | Diagnose separately from a whole-window stall. |

Electron records `MAIN_STALL` with duration and a fixed operation label in `diagnostics-errors.json`. Named synchronous dispatch work uses the existing operation labels. A 25 ms heartbeat covers uninstrumented work under `main.event_loop` and reports observed delay over 200 ms. It measures completed stalls, so it cannot log a process that never resumes or attribute an uninstrumented callback to a specific callsite.

## #110 — Codex

DIFM already captured the Codex thread ID and requested CLI resume. Its adapter only linked rollouts into a new home (`plugins/agent/codex/session-store.mts:13–23`). Jini 0.7.8's `stageCodexHome` requires an app-owned profile to resume a staged thread and marks non-profile launches as scratch. Configure the published runtime's app-owned session store on the existing `codex-state` directory and remove the competing adapter. It keeps the rollout index stable while continuing to stage per-run MCP config. No Jini package change is needed for session resume. A persistent Codex process would require a different transport and is not part of this change.

## #107 — Dev reload

Browser mode previously disabled the Vite socket (`apps/desktop/src/web-host/vite-renderer.ts:33`). It now uses an origin-checked, loopback-only Vite HMR upgrade on the existing dev port, with a CSP nonce for the React refresh preamble. Electron already used Vite for renderer edits but spawned just once (`apps/desktop/scripts/dev.ts:28–40`). The launcher now watches main/preload inputs, stops Electron before rebuilding, and relaunches only on a successful build, keeping Vite alive. See the root README for both commands.

## Verification

- **Chat burst.** Ran the new main-process IPC regression against a detached checkout of `1355b909`. It failed as expected with “main loop ran after 2000 of 2000 events.” On this branch it passed, yielding before all 2,000 events had arrived and preserving every delta in order, the saved reply and the terminal frame. The injected-clock watchdog test covers 200 ms exactly, a named 201 ms block, nested attribution and the fallback heartbeat. The focused Node run passed 15 tests covering chat IPC, chat surfaces, stalls, engine runtime and renderer chat transport.
- **Fake Codex.** Ran `pnpm --filter difm-desktop run build:web` and `node --test development/owed-perf/codex-resume.test.mjs`. Both versions used three turn CLI processes and four separate model-probe processes. The baseline launched `create, create, create`. The revised sequence was `create, resume, resume` with the same thread ID. The fake executable checks that resumed turns see the previous rollout and app-owned index configuration. No real login, model or tool call was used.

  | Request → child JS / request → terminal | Turn 1 | Turn 2 | Turn 3 |
  | --- | ---: | ---: | ---: |
  | Before, ms | 445 / 555 | 226 / 272 | 202 / 329 |
  | After, ms | 527 / 595 | 264 / 308 | 156 / 194 |

  These are single-run fixture timings, not a measure of real Codex latency or proof of a 50-second improvement. A new CLI process still starts for each message.
- **Live reload.** Ran `DIFM_DEV_PORT=5297 DIFM_DEV_OPEN=0 DIFM_USER_DATA_DIR=<throwaway> pnpm run dev`. At `http://localhost:5297/`, verified the document CSP nonce, connected Vite's HMR WebSocket with the token from its served client, edited a temporary renderer CSS module, received an HMR update, and confirmed the transformed module reflected the edit without restarting the host. Removed the probe module and stopped the host. `node --test development/owed-perf/dev-restart.test.mjs` passed with a real file watcher and fake processes, verifying stop → rebuild → relaunch. Playwright's pinned headless Chromium download was denied (HTTP 403), so a rendered browser hand-check and a live Electron restart were not run.
- **Required gates.** `DIFM_GUARD_BASE=f2b33165 pnpm run gates` and `pnpm run guards:fixtures` passed with Node 24.22.3 and pnpm 10.33.2. The error and storage guard counts matched the trusted base. No ceilings, allowances or baselines were changed. No evals, demo cases, journeys or headed runs were launched.
