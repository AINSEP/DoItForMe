# Codex startup (8b)

Codex chat launches independently of the all-engine inventory refresh. Its executor still resolves and validates the requested model for the launch environment. The MCP catalog uses the registry revision to skip reserializing every descriptor on each startup lookup. The bridge retains the same per-run bearer, visible tools and authorization checks, and Jini still stages and cleans a private `CODEX_HOME` for every turn.

Opt-in timing covers chat preparation, launch/model resolution, bridge configuration and descriptor callbacks, home staging, process spawn, stdout, adapter initialization, first tool or text output, first text, and completion. Logs contain IDs, counts, elapsed times and terminal status. No app commands, controls or parity entries were added.

## Verification

| Check | Result |
| --- | --- |
| Chat composer and Send | Pass. Playwright MCP on `localhost:5261`, fake workspace and CLI. Two consecutive prompts produced a reply and a tool record. |
| Tool activity disclosure | Pass. Expanded the latest tool record and confirmed Search Commands returned `task.list` through the real authenticated loopback bridge. |
| Color scheme and viewport | Pass. Inspected chat at [1280 light](codex-startup-2026-12-02/chat-light-1280.png), [1440 light](codex-startup-2026-12-02/chat-light-1440.png), [1280 dark](codex-startup-2026-12-02/chat-dark-1280.png) and [1440 dark](codex-startup-2026-12-02/chat-dark-1440.png). No list, drag handler or dialog was added. |
| Competing inventory refresh | Pass. Codex spawned 7.15 s before a simulated 12 s Claude model probe finished. That Codex turn reached `initializing` in 1.97 s and completed in 2.26 s. |
| Run isolation | Pass. Three fake turns used distinct scratch homes, excluded the fake personal MCP entry, and cleaned up after exit. An in-memory hand-check also verified trace correlation across interleaved runs and payload omission. |
| Catalog scale | Pass. 500 synthetic descriptor lookups took 2,788 ms before and 7 ms using the revision. Registry reads dropped from 501 to one. A later registration refreshed the catalog. |
| Install and build | `npm ci`, `npm run build --workspace @difm/sortable-nav` and `npm run gates` passed. Scenario loading, timing log parsing and `git diff --check` passed. |

Git could not write `FETCH_HEAD` or `ORIG_HEAD`. The GitHub connector confirmed remote `main` was the same commit as the worktree's starting `HEAD` (`849f8bf`). The browser and npm launcher closed. The detached browser host (PID 79499) was still answering on 5261 after the sandbox denied the exact-PID signal.

## Coordinator measurement

Use the same CLI build, model, reasoning setting, profile size, and prompts as the comparison run. Start a fresh app host for each cold sample. Send the follow-up in the same host and conversation for a warm sample. The coordinator can run these cases locally and pass one or more generated `host.log` files to the measurement script.

```sh
DIFM_CODEX_STARTUP_TIMING=1 npm run evals -- --port 5261 --case codex-startup-cold-warm,codex-startup-scoped-tools,chat-overview:codex --repeat 3
node development/scripts/measure-codex-startup.mjs /path/to/host.log
```

The script measures main-process receipt to Codex `initializing`, first output, first text, and terminal run status. The browser/eval wall clock includes renderer submission and rendering. Compare like-for-like runs against the historical 59 s to `initializing` and 88 s total. The startup target is 29.5 s by that baseline. The fixture results verify DIFM's changes and timing coverage. A real CLI run is required to locate the dominant delay in the historical baseline and quantify the improvement. See the [Jini requests](jini-requests-codex-startup.md).
