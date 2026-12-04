# Chat startup, Calendar, and notifications

## Startup measurements

Measured Codex CLI 0.172.0 with short prompts, disposable DIFM profiles on port 5272, and copied file-based login material in a private scratch Codex home. Durations are seconds from the host receiving the turn except where noted. The original app was built at `a5a8a86`.

| Phase | Baseline | Updated first turn | Updated follow-up |
| --- | ---: | ---: | ---: |
| Executor entered | 0.83 | 2.63 | 2.08 |
| Model resolution | 0.23 | 0.51 | 0.41 |
| Staged home | 0.11 | 0.14 | 0.01 |
| OS spawn call | 0.022 | 0.003 | 0.004 |
| Spawn to initializing | 5.64 | 5.53 | 5.92 |
| Received to initializing | 6.92 | 9.87 | 8.83 |
| Received to terminal | 25.42 | 27.60 | 26.06 |

- The largest measured startup interval was inside Codex. The baseline's eight bridge descriptor callbacks took 145 ms from first to last and started 3.73 s **after** initialization. The updated app prepared the eight descriptors and its HTTP listener before spawn in 785 ms and 373 ms. Plugin bundling runs during the app build. The baseline already staged a home with personal settings and MCP servers off. Its only configured server was the DIFM bridge. No evidence from these samples attributes the owner's historical 43–82 s to personal MCP startup, process creation, or plugin bundling.
- In a separate real CLI comparison, an explicit model reached `thread.started` in 6.39 s with an empty catalog cache and 2.49 s with a fresh copied catalog. `turn.started` moved from 9.84 s to 2.90 s. Process creation was under 0.25 s, and a separate file-based `codex login status` check exited successfully in 0.68 s. The CLI logged a failed remote model refresh, then inference attempts failed. The updated browser samples above used an aged cache and reproduced the same startup cost. Neither produced model text. The browser reported `workspace routing discovery failed`.
- DIFM now carries Codex's model catalog between private staged homes, with an optional local catalog seed. The CLI decides freshness. DIFM continues to stage its own tool config and keeps run credentials, listeners, and working directories separate. The short-term optimization keeps the existing subprocess and resume path. A persistent Codex app-server would need Jini lifecycle support for switching or refreshing run-scoped MCP credentials and preserving cancellation, resume, and approval semantics.
- Claude Code 2.1.336 was probed with strict MCP, empty settings sources, and a disposable signed-out home. Spawn was 0.89 s, first `system:init` was 10.54 s, and the CLI reported that it was signed out at 11.93 s. DIFM stages a strict run-specific MCP config for Claude. Both Codex and Claude now use Jini's session-capable HTTP MCP bridge, with stdio as a pre-launch fallback. The picker refresh stays independent from launching any engine. A signed-in comparison for Claude remains open.
- Agy was probed from a disposable home. Spawn was 0.37 s, stderr appeared at 7.62 s, and there was no usable initialization or model output by 30 s. The pinned agy adapter launches a fresh print-mode process per turn. Its config has no supported run-scoped MCP override. DIFM does not add a bridge to agy or edit its global config. A signed-in profile is needed to attribute the delay further.

`DIFM_CODEX_STARTUP_TIMING=1` now records the native engines' launch/model/capability phases, bridge setup, staging, child stream boundaries, initialization, first text, and terminal status. The flag and Codex log prefix remain compatible with `development/scripts/measure-codex-startup.mjs`. The earlier `apps/desktop/src/features/codex-startup/` report covered fake-CLI setup and catalog serialization. Its fast fixture run did not exercise Codex's model discovery or provider routing.

## Calendar and notifications

Calendar reads now include due tasks, active one-time reminders, and synced Google events. Recurring automation stays in Schedules. Creating a matching schedule updates its saved ID, and an identical save leaves its next run and history intact. Matching uses the normalized name and job type or an exact recurring configuration match on timing, job input, and delivery. One-time reminders match on timestamp, text, and delivery. Approval previews show the matched ID and the registry rechecks the target after approval. If multiple matches remain, the command asks for an explicit schedule ID. The owner's schedules were left for owner review.

The browser returned permission `default` in the baseline and `denied` when Retry requested permission. The old transport treated permission refusal as a retryable failure. Browser mode now keeps the notification in the bell with a matching delivery label. Electron 42 and later use the macOS notification API that requires signing. Electron development sends that actually fail on macOS use the same inbox fallback. Packaged sends retain native delivery and its retry policy. The adapter logs native failure without printing alert content. [Electron notifications and signing](https://www.electronjs.org/docs/latest/tutorial/notifications)

Settings and chat share the typed `notification.test` command. The inbox item is created immediately, with optional title and body, and the normal delivery pump handles the system alert. Browser system alerts require browser permission, and quiet hours still apply to desktop delivery. Bell links use the hostname as the label and preserve the full HTTP(S) destination.

### Tovu and Jini references

- Tovu uses Jini's per-run HTTP MCP listener with session mode, a separately minted run credential, and stdio fallback. DIFM follows that integration. [Tovu MCP injection](</Users/la/Programming/Tovu/apps/website/src/assistant/mcp-injection.ts>)
- Tovu documents Claude's config isolation and the login implications of staging an entirely new Claude home. DIFM uses Jini's strict run MCP config and settings-source flags. [Tovu CLI executor](</Users/la/Programming/Tovu/apps/website/src/server/inbound/assistant/agent-daemon-scope-runtime.ts>)
- Tovu's installed Jini UI shows a dedicated test action and requests permission from the user's gesture. DIFM uses that flow with its durable bell and typed command. The renderer changes follow the installed Jini UI/UX skill and existing Settings and bell components. [Jini NotificationsTab in Tovu](</Users/la/Programming/Tovu/node_modules/@jini-ai/ui/dist/features/notifications/react/components/NotificationsTab.hooks.js>)
- The Tovu source search found no schedule-to-calendar projection to copy. DIFM already separates scheduler definitions, run records, and Calendar entries. The correction is at the Calendar projection boundary.

## Verification

| Check | Result |
| --- | --- |
| Install, sortable nav, gates | Pass. `npm ci` used a scratch npm cache because the managed sandbox refused writes to the default cache. `npm run build --workspace @difm/sortable-nav` and `npm run gates` exited 0. Parity, Spanish translation, lint, TypeScript, and production builds passed. |
| Startup benchmark | Partial. Real Codex baseline and updated traces captured. A provider routing error prevented first-token measurement, and the historical 43–82 s gap did not reproduce. Claude and agy could only be measured from disposable signed-out homes. |
| Calendar on 5272 | Pass. The same hourly reminder filled the baseline month with `+22 more` and disappeared from the updated month. The one-time reminder stayed visible in the grid and the Events list at desktop width. |
| Schedule equivalence through chat | Pass, host fixture. A fake Codex CLI sent an authenticated request through the actual HTTP MCP bridge. Approving `schedule.create` with an equivalent hourly name changed minute 10 to 20 on the original ID. The schedule count stayed at one. |
| Immediate test through Settings | Pass. The typed test button increased the unread badge as soon as the action returned. The test appeared with translated title, body, and fallback status in Spanish. |
| Immediate test through chat | Pass, host fixture. A chat request used `notification.test` through the actual authenticated bridge and stored one test inbox item. The scripted fixture reply took 3.11 s to reach first text. This sample measures the host path with simulated model output. The later scratch teardown reported a temporary directory cleanup race after the assertions. |
| Bell retry, links, and close | Pass in bundled Chromium. Retrying the six-attempt fixture with browser permission denied kept it in the inbox and removed the failure affordance. The compact link opened the full URL in a new tab. The close icon dismissed the panel. |
| Visual review | Pass. Inspected light and dark at 1024×700 and 1440×900. The alert body and link fit without taking over the panel. The Spanish header wraps within the same panel width. |
| Native system alert | Partial. A macOS adapter hand-probe exercised Electron's failure event and returned inbox fallback for dev and retry for packaged builds. Signed Electron Notification Center delivery and native click activation need an installed build. |
| Process cleanup | Partial. The baseline host PID 37492 exited when interrupted through its owning shell. The npm launcher stopped, but its detached child PID 58264 still listened on 5272. Exact-PID SIGTERM was rejected by the sandbox with `EPERM`. No second server was started over that listener. |

No automated suites or evals ran. All browser checks used the Playwright MCP on `localhost:5272`. The in-process chat fixture used Jini's private MCP loopback listener and a separate temporary profile. No dependency changes.

The linked worktree index and HEAD locks were denied by the managed sandbox. The commit uses a scratch index seeded from `HEAD` and the branch ref is updated from the shared Git directory. The linked index can still show the inverse of the commit until refreshed locally.

## Screenshots

- 1024×700 Calendar [before](chat-speed-2026-12-03/before-calendar-1024.png) and [after](chat-speed-2026-12-03/after-calendar-1024-light.png).
- 1024×700 bell [before](chat-speed-2026-12-03/before-bell-1024.png), [compact link](chat-speed-2026-12-03/after-bell-1024-light.png), and [dark inbox fallback](chat-speed-2026-12-03/after-bell-1024-dark.png).
- 1440×900 [dark Calendar and bell](chat-speed-2026-12-03/after-bell-1440-dark.png), [dark Settings test](chat-speed-2026-12-03/after-notification-settings-1440-dark.png), and [light Spanish Settings and bell](chat-speed-2026-12-03/after-bell-1440-light-es.png).

## Follow-up · Native conversation resume

DIFM already captured the CLI session ID. The turn launcher never read it, so every prompt took the cold-start path. The launcher now reads the latest confirmed binding from Jini's session store and passes it through the turn plan. Codex continues with `exec resume <id>`, Claude Code uses `--resume <id>`, and agy uses its documented `--conversation <id>`. The agy adapter adds the CLI's `conversation_id` to Jini's initialization event and retains Jini's output parser and existing tool policy. The engine process still starts for each turn.

The binding matches the last assistant reply, engine, model, reasoning selection, and workspace location. A matching turn sends the new message and current attachments and approved context. A cold turn receives the bounded transcript. A resume that fails before identifying the session, producing a reply, or attempting a tool call retries once with the transcript. A failed attempt that may have acted remains visible. Pre-update sessions start once with the transcript because the earlier session rows lacked a workspace and model binding.

The run record sets `desktop_chat_runs.sessionReady` after a terminal engine event confirms a usable native session and the reply is saved. The Jini end payload's `resumable` field concerns retrying a failed daemon run. Native follow-up turns use `sessionRef` and the matching DIFM run record. Codex and Claude still receive a fresh private MCP configuration and credential on every attempt.

Tovu uses the same stored-locator and cold-prompt decision, captures session IDs from the event stream, and clears unconfirmed resumes. [Tovu session binding](</Users/la/Programming/Tovu/apps/website/src/server/inbound/assistant/agent-daemon-run-session.ts>), [Tovu prompt selection](</Users/la/Programming/Tovu/apps/website/src/server/inbound/assistant/agent-daemon-run-start.ts>), [Tovu Jini session store](</Users/la/Programming/Tovu/apps/website/src/assistant/persistence/agent-session-store.ts>). The installed agy help exposes explicit ID resume and Google's NDJSON reference documents the session ID in the initialization frame. [Antigravity CLI reference](https://antigravity.google/docs/cli/reference), [Antigravity headless output](https://antigravity.google/docs/cli/headless/).

### Live Mac measurement on port 5272

Each engine received three tiny prompts in one conversation through the browser host's authenticated AG-UI transport. Session locators are abbreviated below. Codex and agy report accumulated input usage, so the table subtracts the previous total when the same session resumes. Input counts have each vendor's accounting semantics.

| Engine | Turn | Spawn → init (s) | Init → first model text (s) | Total (s) | Input tokens | Session suffix | Resumed |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Codex 0.172.0 | 1 | 0.556 | 5.662 | 22.453 | 95,170 | 9d224ccf | No |
| Codex 0.172.0 | 2 | 0.446 | 6.321 | 7.374 | 27,291 | 9d224ccf | Yes |
| Codex 0.172.0 | 3 | 0.433 | 5.023 | 5.989 | 28,219 | 9d224ccf | Yes |
| Claude Code 2.1.336 | 1 | 1.373 | — | 4.312 | 0 | b66d58fe¹ | No |
| Claude Code 2.1.336 | 2 | 2.038 | — | 3.535 | 0 | b66d58fe¹ | Yes |
| Claude Code 2.1.336 | 3 | 4.672 | — | 6.419 | 0 | b66d58fe¹ | Yes |
| agy | 1 | 0.723 | 3.816 | 6.228 | 9,808 | 549693c4 | No |
| agy | 2 | 0.446 | 2.658 | 4.177 | 2,250 | 549693c4 | Yes |
| agy | 3 | 0.602 | 3.525 | 4.668 | 2,239 | 549693c4 | Yes |

¹ Claude initialized and confirmed that same session on both resumes, then returned `Not logged in` on each turn. The disposable home had no Claude credential, so the script exited 1. The provider emitted zero model tokens and the error text is excluded from first-token timing. A signed-in Claude sample still requires a credential available in the disposable environment.

Codex and agy both exited 0 and answered `mint` on the two follow-ups. The first Codex prompt used four provider requests, including native tool activity. Its warm turns used one request each, with 1,051 and 955 uncached input tokens after subtracting the cache-read counts. Agy used a Gemini API key with settings written only inside its disposable home. [Antigravity CLI authentication](https://antigravity.google/docs/cli/install/)

| Follow-up check | Result |
| --- | --- |
| Real Codex | Pass. Three completed turns on one native session. Both warm startup intervals were below 5 s. |
| Real agy | Pass. Three completed turns on one native session. Both warm startup intervals were below 5 s. |
| Real Claude | Partial. Native resume and startup were measured. The disposable home was signed out. |
| Missing session | Pass with a CLI fixture through the browser host. The second turn's rejected resume attempted no tool or reply, retried once with the transcript in a new session, and saved one reply. The third turn resumed the replacement ID. The CLI fixture verified that all four staged configs contained the DIFM bridge and excluded its synthetic personal server. The measurement script returned 1 for the cold second turn as required. |
| Session binding and migration | Pass with an in-memory database probe. Matching engine, model, workspace, and saved reply reused the session. Legacy rows and mismatches took the cold path. A replay without a terminal event did not promote the session. |
| Dependencies and gates | Pass. `npm ci && npm run build --workspace @difm/sortable-nav && npm run gates` exited 0. Parity reported zero classification errors. The Spanish translation check, lint, TypeScript, and production build passed. No dependency changes or automated suites. |
| Port and temporary files | Pass. The measurement script stopped its browser hosts by PID, and port 5272 was free after every engine and the fixture. The previous job's detached PID 58264 was gone before this follow-up. Temporary profiles, logs, and the scratch npm cache were removed. |

The follow-up refreshed the linked worktree index and used a normal Git commit.

### Repeat the measurement

Run from the repository root with Node 22.18 or later and the selected CLI already authenticated. The default command builds the browser host. Use `--no-build` on later runs of the same build, and optionally supply `--model <id>`. Each invocation needs a different empty data directory. The script prints the full observed session IDs and exits nonzero for missing replies, failed resumes on turns 2–3, or a warm spawn-to-init interval over five seconds.

```sh
node --disable-warning=ExperimentalWarning apps/desktop/scripts/measure-chat-turns.ts \
  --engine codex --port 5272 --data-dir "$(mktemp -d /tmp/difm-measure-codex.XXXXXX)"

node --disable-warning=ExperimentalWarning apps/desktop/scripts/measure-chat-turns.ts \
  --engine claude --port 5272 --data-dir "$(mktemp -d /tmp/difm-measure-claude.XXXXXX)" --no-build

node --disable-warning=ExperimentalWarning apps/desktop/scripts/measure-chat-turns.ts \
  --engine agy --port 5272 --data-dir "$(mktemp -d /tmp/difm-measure-agy.XXXXXX)" --no-build
```
