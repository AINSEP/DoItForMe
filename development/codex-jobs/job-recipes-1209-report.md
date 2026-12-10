# Scheduled Jobs Recipes · 2026-12-09

Implemented in the requested `codex/job-recipes` worktree at `c1deb48e` (origin/main, including PR #16 at `308cbb92`). No rebase or push.

## What changed

- `packages/contracts/src/task-recipes.ts`, schedule and plugin contracts, and the tasks schedule recipe adapters define and resolve declarative recipes, validate typed slots, scope browser access, and persist only recipe provenance on the existing input JSON. No migration.
- `features/tasks/src/adapters/schedule/recipes/` and proposal handling reuse the 60-minute, 20-item proposal queue. Confirmation checks the recipe digest, manifest version, plugin enablement revision and required grants in both UI and chat. Dismiss and repeated confirmation use the same queue.
- The three registry commands, schedule IPC, route parity, examples and the playbook cover the assistant path. The picker, proposal review, schedule row and editor cover the UI path in English and Spanish. Recipe creation cannot widen browser access and saved recipe jobs change it only through `work.setBrowserAccess`.
- Built-ins are Top stories, Daily task digest and Weekly review. One-time prompt jobs require a future slot and consume it once, whether scheduled or started with Run now. One-time reminders still run at their scheduled time.
- Shipped the inbox digest only in `plugins/agent/gmail/plugin.json`. Scoped scheduled engines get the full background command profile. `integration.listTools` and `integration.call` are background commands, and a granted read is admitted without a write approval. Gmail exposes `mail.list_unread` and `mail.read_thread` as reads. Preview requires both grants and confirmation rechecks them. No live Gmail account was used.

## Choices and checks

- Recipe previews default to the first available local scheduled engine. Recipes use the existing desktop delivery and run output. Top stories shows the date only for one-time runs and a weekday only for weekly runs. One-time jobs catch up if missed, recurring jobs default to skipping missed occurrences. Ambiguous fall-back times use the earlier instant, and nonexistent local times are rejected.
- Disabled recipes are omitted by default and listed with a reason when `includeDisabled` is requested by the picker. Plugin recipes cannot shadow built-ins, and ambiguous plugin recipe IDs are omitted. The two chat routes had no schedule tool entries to extend.
- **28/28** targeted Node tests passed across five new files. Used a scratch source-resolve loader and existing cached dependencies after the requested frozen install failed with registry DNS `ENOTFOUND`.
- Route/tool parity passed from a source snapshot with cached dependencies (697 routes and IPC actions, 0 errors). The i18n guard and `git diff --check` passed. The transport guard stopped at `Nonliteral mapping in chatCommandRoutes`, outside these changes. The playbook fixture guard could not load `@jini-ai/platform` in its seed subprocess.
- `pnpm run check:quick` could not complete after the failed install. Changed-file lint passed with cached Oxlint 1.95.0 (pinned version 1.97.0 unavailable). The pinned tsrs launcher could not resolve the worktree dependencies. A scratch source type probe reported no diagnostics on the changed recipe and schedule files, but does not replace the normal check.
- No full tests, full gates, builds, evals, journeys, chat or browser hand-check, owner data, or real engine logins. The live approval relay, browser reading and Gmail session were not exercised.
- Worktree staging was denied at the read-only Git index. A portable commit patch was generated from an isolated temporary Git index against the same base, leaving the feature changes unstaged in the requested worktree. Nothing was pushed.

## Root cause and layer

1. The built-in task digests need task rows and due/status fields (`recipes/builtin.ts`).
2. Their scheduled run uses the background scope rather than the interactive chat scope (`schedule/engine.ts`).
3. Background scope filters commands before exposing them (`commands/mcp.ts`).
4. `task.list` had read risk but no background flag, so the filter did not expose it (`tools/records.ts`).
5. The existing mode-based allowlist did not distinguish task reads needed by unattended schedules from reads in other background modes.

Root + Layer: App command admission omitted the scheduled-digest dependency. Only read-risk `task.list` is newly allowed for scheduled runs, with no task writes or broader messaging grants.

Jini asks: No new asks beyond the existing reusable blueprint validator and preview request.
