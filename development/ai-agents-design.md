# AI Agents for Do It For Me

## What the owner gets

**AI Agents** sits directly under **Chat** in the left sidebar. An agent is a saved way to do a job. It bundles a role, instructions, ready-made skills, plugins, a preferred engine, and rules about what it may do before asking. Chat remains the place to work with it. The Dashboard and Schedules can start the same kind of run.

Start with **Job Hunter**. Give it a posting and a résumé, or ask it to find a posting that fits. It prepares a tailored résumé, fills supported fields in the Chrome tab you share, and leaves the application ready for you to submit. The Job Applications tracker shows the posting, drafts, and anything still waiting on you. You can ask in Chat to make, change, or run an agent.

## What exists today

Paths in this section are relative to the DIFM repository unless labeled otherwise.

| Area | What an agent can reuse today |
| --- | --- |
| Skills | The Skills page, bundled and imported `SKILL.md` packages, capability checks, and explicit `/skill` selection. Reuse these skills by reference. `apps/desktop/src/renderer/pages/Skills.tsx`, `apps/desktop/src/main/skills/service.ts`, `apps/desktop/src/main/skills/commands.ts` |
| Agent Plugins | The package system installs and enables skills, guidance, integrations, and contributions such as task types. Chat can suggest relevant plugin guidance and report what it used. `apps/desktop/src/main/plugins/{agent-packages,auto-plugin-runs}.ts`, `apps/desktop/src/main/chat-agent-plugins.ts`. The bundled `plugins/agent/difm-playbook/skills/difm-playbook/SKILL.md` teaches how to operate DIFM and links to per-page command references. |
| Instructions | Settings → Instructions is an empty placeholder in `apps/desktop/src/renderer/pages/Settings.tsx`. Root `AGENTS.md` guides coding in this repo. In the app, accepted Memory instructions are the closest equivalent. `apps/desktop/src/main/desktop-agent-turn-policy.ts` assembles run guidance. |
| Memory | DIFM's `packages/memory/src/{model,recall,write-policy}.ts` stores facts, preferences, and instructions with optional conversation scope. `apps/desktop/src/main/memory/run.ts` describes search and proposals, and `apps/desktop/src/renderer/pages/memory/MemoryPage.tsx` is the review surface. Skill feedback is a separate opt-in path from `apps/desktop/src/renderer/components/ChatSkillFeedback.tsx` to `apps/desktop/src/main/plugins/skill-learning.ts`, with review, acceptance, and rollback in `skill-learning-ipc.ts` beside it. |
| Schedules and watches | `apps/desktop/src/contracts/schedules.ts` supports recurring prompts, URL/RSS watches, reminders, execution limits, and delivery routes. `apps/desktop/src/main/scheduler/{watch,watch-diff,run-prompt}.ts` already handles baselines and diffs, skips prompt runs when there is no change, and deduplicates entries for plugin feed readers. `apps/desktop/src/main/scheduler-wiring.ts` owns the schedule lifecycle and proposals. |
| Task types and Job Applications | `plugins/agent/apply-to-jobs/plugin.json` contributes Job Applications with screening, draft, review, and owner-only submission steps, plus a feed reader. `apps/desktop/src/main/plugins/task-contributions.ts` registers task types, and `apps/desktop/src/main/tasks/{service,tools}.ts` provides records, saved answers, drafts, and progress. |
| How the AI can act | Plugin, browser-tab, and computer modes have workspace toggles, target permissions, active access, and audit history. Existing action and command approvals still apply. `apps/desktop/src/renderer/pages/action-modes/ActionModeSettings.tsx`, `apps/desktop/src/main/action-modes/{store,router}.ts`, `apps/desktop/src/main/commands/{service,mcp}.ts` |
| Engines and models | The local choices are Claude Code, Codex, and agy (Antigravity). The picker also has an optional Fast API-key preset. The host discovers models and tool support. Claude Code and Codex currently get the full scoped DIFM command surface. `apps/desktop/src/contracts/chat-engines.ts`, `apps/desktop/src/main/desktop-agent-{inventory,selection,turn-policy}.ts`, `apps/desktop/src/renderer/components/ChatPanel.tsx` |
| Owner's Chrome | `apps/desktop/src/main/desktop-agent-turn-policy.ts` can enable Claude in Chrome on Claude Code turns and instructs it to ask before external changes. DIFM's browser-tab path uses `tab.*`, shared-origin grants, and a document policy for supported actions and reviewed submissions. `apps/desktop/src/main/browser-tab/wiring.ts`, `plugins/agent/browser-tab/document-policy.js` |
| Notifications and Dashboard | `packages/notifications/src/{service,sqlite-outbox}.ts` provides delivery and durable retry state. `apps/desktop/src/main/scheduler/delivery.ts` links alerts to schedule runs. `apps/desktop/src/main/dashboard.ts` and `apps/desktop/src/renderer/pages/Dashboard.tsx` already surface urgent notifications, pending approvals, tasks, and recent problem runs. |

### What to borrow from Jini and the other products

- **Jini 0.7.4, installed locally.** All 22 installed `@jini-ai/*` packages report 0.7.4. `node_modules/@jini-ai/core/dist/contracts/agents/definition.d.ts` describes engines, native tool policy, model and reasoning options, and prompt overlays. `node_modules/@jini-ai/agent-runtime/dist/custom-instructions.d.ts` resolves workspace-level instructions into an overlay. `node_modules/@jini-ai/chat/dist/embed-widget/browser/agent-inventory.d.ts` serves the engine picker. `node_modules/@jini-ai/agentic/dist/react/skills/use-skills.hooks.d.ts` exposes Skills hooks, and `node_modules/@jini-ai/memory/dist/index.d.ts` exposes notes, extraction, and verification primitives. `node_modules/@jini-ai/agent-plugins/dist/lifecycle/manifest.d.ts` supports namespaced metadata, installable plugin identity, and dependency hints. In the inspected APIs, DIFM would own the saved persona record, selector, permissions, and trigger bindings.
- **Tovu** (`/Users/la/Programming/Tovu`, `0658e341ba`). `content/agent-plugins/how-tovu-works/plugin.json` and `content/agent-plugins/how-tovu-works/skills/build-agent-plugin/SKILL.md` show reusable skills with host guidance and separately declared contributions. `apps/website/src/features/agent-plugins/bundled-catalog.ts` selects upstream packages. `apps/website/src/server/inbound/assistant/agent-daemon-scope-runtime.ts` layers workspace Instructions onto host guidance. `.claude/agents/opus-high.md` is a repo-side persona for coding-agent dispatch with model and effort frontmatter. Borrow the declarative role and namespaced package data.
- **Open Marketing** (`/Users/la/Programming/Open-Marketing`, `6d106198f`). `apps/studio/src/widgets/om-chat/OMChatRuntime.hooks.ts` selects the engine and effort. `apps/studio/src/widgets/om-chat/OMChatPane.hooks.ts` tracks plugin chips separately and supplies plugin context to the run. `apps/server/src/agent-plugin-discovery.ts` resolves enabled packages and `apps/agent/src/runtime/cli-bridge.ts` routes the run's supplied tools. `content/agent-plugins/meta-ads/plugin.json` shows a capability package with host-specific connection metadata. Borrow the independent engine and plugin selectors as inputs to a saved profile.
- **Hermes-style learning** follows the owner's entry in `todos.md`. After a turn, a background reviewer records useful facts and creates or patches skills based on successes and corrections. Safe lessons apply automatically. A curator merges or archives duplicates, keeps backups, and reports changes. DIFM's existing proposals, source runs, revisions, and rollback give this loop a starting point. Put its correction and undo controls in the agent's Activity/Learning tab.

## The screens

- **AI Agents list.** Show built-in starters and personal agents with a one-line purpose and any setup blocker. Open a starter, duplicate it to customize, or create your own. Open in Chat puts its chip in the existing composer. Run opens that composer with the agent selected and the requested task ready to send.
- **Agent detail.** **Persona** edits name, purpose, instructions, and preferred engine. **Skills & plugins** picks installed items and shows missing or disconnected dependencies. **Permissions** explains what it can do, what asks first, and what is blocked. **Schedules/Watches** links to the existing schedule editor and history. **Activity/Learning** shows run status, the originating chat or schedule, and later the lesson source, diff, edit, and undo.
- **Chat.** Put an agent picker in the main composer and dock. `@Job Hunter` selects the same chip by ID. The chip names the agent and its resolved model, and can be cleared. It applies to the next turn. The app can suggest a chip for a matching task, which takes effect when the owner selects it. The engine picker can override the preferred engine for that turn if it can enforce the same policy.
- **Dashboard.** Add a small Run agent entry that opens Chat. Later link agent runs that need attention, pending approvals, and new-match alerts to the existing run, task, or notification. Keep full history on the agent detail and Schedules.
- **Smallest useful v1.** Ship Job Hunter, a list and editable personal copies, Persona, dependency and permission summaries, recent runs, the composer picker, and the Dashboard shortcut. Give new personal agents scoped reads and reversible local drafts by default. Show only available tabs. Add Inbox Triage, Office Assistant, `@` and suggestions, and schedule/watch controls after the manual Job Hunter flow is proven.

## Agent record and run model

| Field | Purpose |
| --- | --- |
| `id`, `handle`, `name`, `description`, `state` | Stable ID, unique local mention handle, display text, and active/archived status. Renaming keeps existing run and schedule links. |
| `source`, `templateId`, `templateVersion` | Built-in or personal origin, and optional starter/package provenance. |
| `schemaVersion`, `revision`, `createdAt`, `updatedAt` | Migration format, immutable saved revision, and timestamps. Updates take an expected revision and return a conflict if a newer edit won. |
| `instructions`, `skillRefs[]`, `pluginRefs[]` | Persona text, ordered skill references (`pluginId` and skill key), and required or optional plugins by stable ID. Resolve and record effective skill versions and package digests when a run starts. |
| `enginePreference` | Runtime ID, optional catalog model ID and effort, plus required capabilities such as scoped commands or browser fill. |
| `permissions`, `learning` | Read/write capabilities, target scope and allow/ask/blocked choices, approved data references, and learning opt-in. Trigger bindings and run events live in their owning stores. |

**Storage and updates.** Keep personal records and revision history in the workspace `app.db`, opened via `apps/desktop/src/main/desktop-database.ts` and included in the existing backup archive (`apps/desktop/src/main/backups/archive.ts`). Store agent run metadata alongside existing chat runs or schedule runs. Keep starter definitions and job-specific rules in `plugins/agent/<name>`. Ship stable starter IDs and versioned defaults. Duplicate a starter to edit it. Built-in updates affect future manual starts from that starter. Personal copies keep their own revision history, and schedules retain their pinned definition. Archive preserves prior runs, clears pending composer selections, and pauses bound schedules. Restore leaves schedules paused until reviewed.

**Export and packages.** A versioned JSON export can carry a reviewed persona, dependency IDs and versions, and requested permission rules. Import previews missing dependencies and asks before activation. Exclude local data links, account bindings, grants, runs, learning history, and enabled schedules. A package can ship an agent *template* via a DIFM extension such as `extensions.difm.agentTemplates`, along with skills and contributions. A runnable personal agent is an instance of that template or a standalone local record. Package installation and activation stay with the existing lifecycle, and packaged requests grant zero access by themselves.

**Run scope.** Resolve the revision, engine, skills, plugins, data refs, and policy at acceptance. The effective scope is the intersection of the agent policy, workspace mode and target settings, current connection/tab grants, engine capability, and trigger limits. An `allow` skips an agent-specific prompt only where existing host policy also permits the effect. A block wins. Keep permission expansion and external effects on existing owner approvals. Check again at dispatch and after an approval so revocation takes effect during the run. Enforce the policy in the host registry and tool bridges. Layer the agent persona and selected skills under host guidance. Treat pages, mail, and run output as data. Keep native tools or browser routes unavailable when the host cannot enforce those boundaries.

**Engine choice and turns.** Resolve a validated one-turn override, then the agent preference, then the existing Chat selection when the agent has no preference. An unavailable configured engine or model yields a setup or replacement choice. Show the chosen engine before starting. Use a fresh native session when the agent, revision, engine, model, or effective scope changes, with approved DIFM conversation context carried forward. Keep the existing `agentId` runtime field and add a distinct `agentProfileId` and revision to the typed send/run metadata. Persist the trigger, effective engine/configuration, tool outcomes, and task or notification links for audit. Read older turns with no profile as ordinary Chat turns.

**Schedules and watches.** Extend existing schedule records with an optional bound agent ID and revision. Review the prompt, timing, limits, delivery, and effective policy together using the existing schedule proposal. Resolve the pinned configuration at each start against live permissions. Updating the binding is an explicit review, and a missing dependency blocks the run with a reason. Background runs keep the existing scoped-tool and external-write restrictions and have no live Chrome grant. Watches remain scheduler jobs, with the match rule, source, baseline, and seen state owned by the watch. A model-free watch can be attributed to Watcher without starting an engine. A match can feed a separately permitted prompt run in a later phase.

## Typed commands and parity

Use the desktop registry in `apps/desktop/src/main/commands/service.ts` and the existing `find`, `get`, `search_commands`, `describe_command`, and `invoke` bridge in `commands/mcp.ts`. Use shared typed input/output schemas, stable IDs, paginated reads, and the same validation and approval rules from UI and Chat.

| Controls and AI intent | Registry commands |
| --- | --- |
| Browse, inspect, open | `agent.list({query?, cursor?})`, `agent.get({id, revision?})`, `agent.open({id?, tab?})`, `agent.context({id?})` |
| Create, duplicate, change, remove, restore | `agent.create({definition})`, `agent.duplicate({id, name})`, `agent.update({id, expectedRevision, patch})`, `agent.delete({id, expectedRevision})` (archive), `agent.restore({id})`. Skill, plugin, engine, and permission edits use typed patches. |
| Pick, clear, and start | `agent.attach({target: chat, composerId, agentId})`, `agent.detach({target: chat, composerId})`, `agent.run({id, prompt?, conversationId?, runOptions?, requestId})`. A composer can belong to a new chat draft. Missing prompt opens the composer with the agent selected. A supplied prompt uses Chat admission and approvals and returns a run ID. Deduplicate by request ID. Queue AI-initiated runs after the calling turn with fresh admission, and block chained runs from background jobs. |
| Read activity and open the source | `agent.history({id, cursor?})`, `agent.openRun({id, runId})`. Delegate to existing chat and schedule-run links. |
| Schedule/watch setup and changes | Extend `agent.attach` and `agent.detach` to accept `schedule` or `watch` targets with their schedule ID and the reviewed revision. Reuse `schedule.overview`, `schedule.context`, `schedule.create`, `schedule.update`, `schedule.setPaused`, `schedule.run`, `schedule.delete`, `schedule.history`, and `schedule.openRun`. |
| Export/import and learning | `agent.export`, `agent.previewImport`, `agent.import`, `agent.learning.list`, `agent.learning.get`, `agent.learning.update`, `agent.learning.undo`, and `agent.learning.archive` in the phases that expose those controls. Delegate to Memory and skill revision stores. |

`get_page_context` should supply current surface and tab, visible rows with IDs and positions, focused agent/revision, composer ID and draft selection, current conversation ID when available, plus selected run, schedule/watch, or lesson IDs. `agent.context` supplies available engines/models/effort, plugin and skill status, effective permission choices and reasons, and setup blockers. Reuse `schedule.context` for readers, time zone, and delivery choices. Limit data to the current workspace and omit secrets and private contents from display summaries.

Proposed entries in `development/parity/route-tool-parity.json` follow the controls each route exposes.

- `route /agents` maps to `agent.list`, `agent.open`, `agent.create`, `agent.duplicate`, `agent.run`, and `get_page_context`.
- `route /agents/:id` and implemented `?tab=` variants map to `agent.get`, `agent.context`, `agent.update`, `agent.delete`, `agent.history`, `agent.openRun`, and the relevant schedule or learning commands.
- Existing Chat, dock, Dashboard, and Schedules entries add the appropriate `agent.attach`, `agent.detach`, `agent.run`, and `agent.openRun` bindings. Add `ipc difm:commands:invoke/agent.<action>` where inventoried and list new route variants in `development/scripts/check-route-tool-parity.ts`.

Future hand-checks must exercise each new control in the UI and ask the AI to achieve the same outcome through Chat. Owner approval, account sign-in, and the final job submission remain owner actions.

## The four starters and their first real tasks

### Job Hunter

- **Persona and setup.** A meticulous application coordinator that uses confirmed facts and flags unknowns. It uses `job-screening`, `cover-letter`, `watch-job-feed`, and a new résumé tailoring and browser handoff skill. It pulls in `apply-to-jobs`, `web-search` for discovery, and `browser-tab` for scoped Chrome form work. Preferred engine is Claude Code with Opus from the available model catalog.
- **Permissions.** Read public postings, approved résumé files and saved candidate facts. Save local tracker records and drafts. Fill supported fields only on the shared origin. Leave credentials, legal/consent answers, and ambiguous controls for the owner. Block application submission, publishing, and any alternate route to those outcomes. Use Opus with the DIFM tab bridge for v1 form writes. Claude in Chrome can be used where equivalent restrictions can be enforced.
- **First pass.** Find or open a real posting, tailor a résumé from confirmed experience, and prepare the real application in the owner's shared Chrome tab. Stop before Submit, show the filled fields and remaining owner steps, and save or update the Job Applications record without claiming submission. The owner confirms submission separately.
- **Missing today.** Connect discovery, résumé output, safe fill, and tracker upsert into one flow. Add the per-run browser restriction and verify the real ATS field and file-upload path. If a required action may submit, autosave externally, or cannot be safely classified, hand it to the owner and keep the tracker at the actual state.

### Inbox Triage

- **Persona and setup.** A discreet inbox coordinator that groups threads by urgency and cites the message behind each proposed next step. It uses `inbox-triage` and `draft-reply` from `gmail` on a connected account. Preferred engine is Claude Code with Sonnet.
- **Permissions.** Read the chosen inbox and make local summaries or drafts. Ask before saving a draft to Gmail or changing mailbox state. Block sends and deletes for this starter.
- **First pass.** Triage real unread threads, identify supported deadlines, and draft one reply for review.
- **Missing today.** Enforce agent-level mailbox scope and separate draft access from send access across all available paths. Gmail already supplies the guided read and draft flow.

### Watcher

- **Persona and setup.** A quiet monitor that reports only newly matching items with a source link. It needs a match-watch setup skill based on `watch-job-feed`, and uses `difm-playbook` and a source reader where needed (such as the one in `apply-to-jobs`). Scheduled polling defaults to model-free. Interactive setup prefers Codex with its default model.
- **Permissions.** Read an approved public source and send alerts only to the configured delivery route. Block browser and source writes.
- **First pass.** Set up the Tibo Codex-reset watch on the owner-supplied source, take a silent baseline, emit one alert for the first new matching item, and emit none for unchanged polls, nonmatches, edits, or reappearance of the same ID.
- **Missing today.** Add a new-match mode for feeds and sources that yield stable item IDs. Store all observed IDs, including nonmatches, to distinguish new items from edits. Match new items against the saved rule and record seen state plus the notification outbox entry atomically. A source or rule change starts a fresh silent baseline. Keep no-match runs, even at high severity, and failed reads visible in run history only.

### Office Assistant

- **Persona and setup.** An organized coordinator that turns approved meeting material into documents, follow-ups, and calendar proposals. It uses `meeting-notes`, `meeting-action-items`, `document-to-action-items`, and `plan-my-day`, supplied by `meetings`, `action-items`, and `google-calendar`, plus `difm-playbook` for the Office tools. Preferred engine is Claude Code with Sonnet.
- **Permissions.** Read selected meeting material and calendars that the owner has connected. Create local Docs and task drafts. Ask before external calendar writes or messages. The owner signs documents.
- **First pass.** Turn a real selected meeting transcript into a saved meeting brief and reviewable action items, then propose a follow-up slot from the chosen calendar.
- **Missing today.** Carry explicit document, task, and calendar scope across one run and keep the proposal accessible when a workspace or integration rule blocks a write.

## Phases and ownership

Estimates are working days per role and assume the existing registries, Chat, and schedule surfaces are reused. Live checks depend on owner-provided accounts and consent at implementation time.

| Phase | Codex code | Claude UI agent |
| --- | --- | --- |
| **v1 · Job Hunter** | **4–6 days.** Agent store, revision and seed, typed commands and parity, Chat/Dashboard entry, run admission with enforced permission cap, capability gating, Job Applications and Chrome handoff. Exit on the real posting with a verified stop before Submit. | **3–4 days.** Nav under Chat, list/detail with personal edits and setup states, picker chip in both composers, Dashboard shortcut, and run/owner handoff views. |
| **v2 · All four starters** | **5–8 days.** Reviewed schedule/watch bindings, new-match deduplication and notifications, Inbox and Office scoping, remaining starter templates and commands. Exit on each starter's first task. | **4–6 days.** Mentions and suggestions, permissions editor, Schedules/Watches tabs, activity history and Dashboard attention links. |
| **v3 · Learning and sharing** | **6–10 days.** Reuse proposal and revision stores for bounded after-turn review, agent-scoped facts/skill overlays, conflict-safe curator and rollback, and JSON/template import/export. Auto-apply only low-risk lessons grounded in user feedback or confirmed outcomes. Permissions, engine changes, and external actions keep their existing authorization. | **4–6 days.** Activity/Learning feed with source chat, diff, edit, archive and undo, learning settings, and import/export preview showing dependencies and requested access. |

## Owner decisions

1. **First release scope** — Ship Job Hunter in v1 and bring the other three starters in v2 after their real-task checks.
2. **Chrome access for applications** — Default to Opus with DIFM's scoped tab bridge for writes, and add native Claude in Chrome writes when the host can enforce the same stop.
3. **Agent permissions** — Default to scoped reads and reversible local drafts, with existing owner approval for external effects and a hard block on job submission.
4. **Schedule updates** — Pin the reviewed agent revision and require a new review to change it. Apply live revocations immediately.
5. **Learning behavior** — Enable automatic low-risk, agent-only lessons after the owner opts in. Put the source, edit, and undo in Activity/Learning.
6. **Sharing** — Start with permission-free JSON export and offer package templates when authors need to ship skills alongside them.

## Design verification

Read the local main baseline, DIFM sources and parity inventory, installed Jini declarations, and both sibling checkouts. Checked cited paths, the line limit, and whitespace. Live workflows, builds, and tests were outside this review.
