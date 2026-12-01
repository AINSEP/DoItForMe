## Job 3 · Durable task runner

### What shipped

- `@difm/tasks` owns the ordered step lifecycle, fenced attempts and step versions, exact human review, evidence, and redacted action receipts. Its additive SQLite schema uses `app.db`. Recovery marks active attempts interrupted and unsettled receipts unknown. A fresh attempt starts only after a user action.
- A task run uses the engine and model selected in the assistant picker. The Jini host supplies the task type, fields, effective plugin skills, and task-scoped tools. Open steps and the approved draft snapshot control progression. Agent turns time out after 10 minutes. A successful engine exit without a recorded step outcome leaves the step incomplete.
- Work → Inbox opens a durable review with Approve and continue, Reject, and Edit and continue. Review binds the task, step, playbook revision and draft contents for 24 hours. Dispatch checks the same binding and consumes it once. Apply to Jobs stops at the final human handoff. The owner records confirmed submission and evidence in the existing task editor.
- Task tools save text drafts and evidence on the task. Available external MCP tools need a current read grant and an explicit read-only annotation. Receipts hold an opaque target digest and coarse outcome. Task runs admit external reads only.

### Files and commits

- `packages/tasks/` contains the public API, workflow policy, ports, and SQLite adapter.
- `apps/desktop/src/main/task-runner-*.ts` and `apps/desktop/src/contracts/task-execution.ts` wire the engine, IPC, plugin context, current grants, and artifact and evidence storage.
- `apps/desktop/src/renderer/pages/task-runner/` provides Run and Inbox review controls. Apply to Jobs 1.1.0 adds a Posting text field and evidence checks for Screening and application drafts.
- `1d63a9e` · Build durable task execution and scoped agent runs
- `17ae7bd` · Expose task runs and reviews in Work

### Try it

1. Select a signed-in Codex or Claude CLI in the assistant picker. Open **Agent Plugins → Add a plugin → Review bundled plugin**. Install or update **Apply to Jobs**, then enable it under **Installed**.
2. In **Tasks → Job Applications**, add confirmed candidate facts through **Reference data**. Open a task with a real posting. Paste the relevant text into **Posting text**, or use a source URL with a supported, read-granted MCP tool.
3. Click **Run**. Open the task under **Work → Inbox** when it asks for review, and expand the drafts under **Artifacts**. Try **Edit and continue** to revise a draft, or **Approve and continue** to accept it as shown. **Reject** stops the attempt and preserves its drafts.
4. Close and reopen the app with a task waiting for review. The decision should still be available. For interruption recovery, close the app during an active run and reopen that task. The detail should report **Run interrupted** and offer **Run again**.
5. When the task reaches **Ready for you to submit**, finish any protected steps yourself. If you submit, use **Edit task** to record **Submitted (confirmed)** and enter confirmation evidence.

### Gaps and verification

- Codex and Claude are the supported task engines because their current desktop bindings have scoped tool policies. A URL-only task needs an admitted read tool or pasted posting text. The runner has local text artifacts, and this worktree's Library surface handles PDFs.
- The runner processes one ordered playbook per task and checks required draft kinds. Cross-task dependencies, scheduled execution, and destination reconciliation are outside this job.
- Root `npm run gates`, `npm run typecheck`, and `npm run build` passed. The task package's typecheck and build ran through the desktop scripts. Verification was limited to those commands under the overnight rules.

### Jini requests

- Publish the fenced task lifecycle, SQLite migration, and typed evidence checks with host-injected task and artifact ports.
- Add durable approval proposals with a transaction that can redeem an exact plan and reserve its receipt together. Let effect adapters reconcile unknown outcomes by a stable destination key.
- Apply per-run tool visibility to the assistant catalog as well as startup tools. Publish isolation capabilities for additional engines so desktop can admit them to task runs.

## Job 4 · Scheduler and cron jobs

### What shipped

- **Work → Schedules** shows the next occurrence, last result, pause state, and paged history. Create or edit an hourly, daily, weekday, weekly, or five-field cron schedule in a named timezone. Run a schedule now, pause or resume it, or delete it and retain its history.
- `@difm/scheduler` claims an occurrence and advances its pointer in one transaction in `app.db`. Four workers process due jobs and fence overlapping runs of the same schedule. Launch can run one missed occurrence or record a skip. Recovery marks abandoned claims interrupted and preserves their occurrence records.
- Chat retention defaults to **2 GB occupied** and deletes up to 25 eligible chats per run, starting with the least recently updated. It protects pinned chats and active turns, removes the selected chats' local transcript and run data, and records the attempted and completed deletions. **Protect chats from retention** uses the chat store's existing pin operation.
- A scheduled agent copies an existing task into the same enabled task type and saves a local draft in **Work → Inbox**. The optional Greenhouse source reads a public board by name and remembers the postings included in successful drafts. The model runs on local Ollama with a deadline, a token reservation, and a $0 hosted spend limit. Its available output is a local draft. [Ollama local API](https://github.com/ollama/ollama/blob/main/docs/api/introduction.mdx), [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html)
- The assistant can call `schedule_create`, `schedule_list`, and `schedule_pause`. Creation stores a pending proposal. **Confirm and create** in Schedules commits the proposal shown on screen.

### Files and commits

- `packages/scheduler/` contains the public API, cron adapter, runner, retention policy, SQLite migration, and fake-clock stress tests.
- `apps/desktop/src/main/scheduler-wiring.ts`, `apps/desktop/src/main/scheduler/`, and `apps/desktop/src/contracts/schedules.ts` wire trusted IPC, assistant tools, task templates, and the retention and provider adapters.
- `apps/desktop/src/renderer/pages/schedules/` contains the editor, proposals, pinning controls, schedule list, and history.
- `ca18467` · Add durable scheduler and cron stress cases
- `832e7bb` · Wire schedules into desktop Work and assistant tools

### Try it

1. Open **Work → Schedules → New schedule**. Choose **Chat retention**, leave the threshold at **2 GB**, set a time and timezone, and click **Create schedule → Run now → History**. Below the threshold, the result shows zero removals. Use **Protect chats from retention** to pin a chat before trying removals in a disposable profile.
2. Ask the assistant to propose a weekday chat retention schedule at 8 a.m. Open **Work → Schedules → Assistant proposals**. Review the timezone, threshold, and launch behavior, then click **Confirm and create**. Try listing and pausing it from Chat.
3. Enable a task plugin such as **Apply to Jobs** and create a task to use as a template. With a recent Ollama server running locally and cloud features disabled, choose **Run from a task template** and select the task and an installed model. Enter the instructions and optionally a public Greenhouse board name. Click **Create schedule → Run now**, then open the resulting draft in **Work → Inbox**.
4. Try **Advanced cron** with `0 8 * * 1-5`. For catch-up, schedule an upcoming occurrence, quit the app through its Quit command, and reopen after it passes. The history shows **Launch catch-up** or a skip, according to the schedule setting.

### Gaps and verification

- Maintenance frees reusable SQLite pages. Reducing the physical file size requires SQLite compaction. The deadline is checked between chat deletions, and a synchronous SQLite operation can finish after the deadline.
- The scheduled agent executes one local drafting turn. Use the regular task runner for the full interactive playbook. The optional feed processes up to 10 unseen postings per run from the selected board. Assistant proposals expire after one hour or when the process exits.
- Root `npm run gates`, `npm run typecheck`, and `npm run build` passed. These scripts also ran the scheduler package's typecheck and build. The overnight rules left tests and app launches unrun.
- `packages/scheduler/test/cron.test.mjs` covers all five fields, lists, ranges and steps, invalid inputs, both DST transitions in Los Angeles and London, leap day, and month end.
- `packages/scheduler/test/scheduler.test.mjs` covers timezone edits, catch-up once and skip on launch, slow-run overlap, 1,000 schedules due together, pause and resume, deletion mid-run, time/token/cost limits, and interrupted occurrence recovery without replay.
- `apps/desktop/src/main/scheduler/chat-retention.test.ts` covers oldest-first removal, pinned and active chat protection, deletion receipts, and a fresh size check after concurrent maintenance. After building, the owner can run `node --test packages/scheduler/test/*.test.mjs` and `node --import tsx --disable-warning=ExperimentalWarning --test apps/desktop/src/main/scheduler/chat-retention.test.ts` from the repository root.

### Jini requests

- Publish five-field cron and explicit missed-slot policy as portable routine primitives, with a typed job outcome that can omit project, conversation, and agent IDs.
- Offer a size-based retention adapter over the published chat store with a host-supplied active-chat fence, event-log cleanup, and deletion receipts.
- Expose a local-only provider mode with context and output caps, a pre-dispatch usage reservation, and a forced local model selector. Add an independently settled delivery outbox if scheduled notifications are added later.

## Job 6 · Notifications

### What shipped

- `@difm/notifications` records each event once and tracks its desktop delivery status and attempts in `app.db`. The published Jini fenced outbox worker retries confirmed send failures. Ambiguous sends stay marked **Desktop delivery unknown**. **Retry delivery** on a failed item queues another desktop send and preserves the task or schedule result.
- Desktop SQLite triggers journal task and schedule transitions with their source writes. Alerts cover tasks waiting for you, task completion and failure, and schedule runs that succeed, fail, reach a limit, or are interrupted. Open task approvals get one reminder in their final hour. A delayed alert for a resolved wait or expired approval stays in the inbox and skips desktop delivery.
- **Settings → Notifications** controls the five triggers and local-time quiet hours. All triggers start enabled, with quiet hours off. During quiet hours, events still arrive in the bell inbox while desktop delivery waits. Native alerts show the outcome category. The in-app inbox shows the task or schedule name.
- The toolbar bell shows the unread total, the 30 most recent notifications, and **Mark all read**. Clicking an inbox or native notification opens the task or the exact schedule run.

### Files and commits

- `packages/notifications/` owns the public API, queue policy integration, SQLite migration and adapter.
- `apps/desktop/src/main/notifications-wiring.ts`, `notification-sources.ts`, `notifications-migration.ts`, and `desktop-notification-adapter.ts` connect durable outcomes, approval deadlines, Electron, and trusted IPC.
- `apps/desktop/src/contracts/notifications.ts` and `apps/desktop/src/renderer/pages/notifications/` hold the bridge contract, bell, and preferences. The Tasks and Schedules pages resolve notification links.
- `010adcb` · Add durable notification delivery outbox
- `34b822f` · Wire desktop notifications and notification preferences

### Try it

1. Open **Settings → Notifications**. Leave the task triggers on. In **All Tasks**, open an existing task you can safely edit and change its status to **Waiting on you**. Click the bell and then the new item to reopen the task. Mark the task **Done** to see the separate completion alert.
2. Open **Work → Schedules** and click **Run now** on a safe schedule in the current profile. When it finishes, click the native alert or the bell entry to open that run’s history. With quiet hours spanning the current local time, the bell entry should arrive while native delivery is queued. Turn quiet hours off and save to release the queue.
3. Leave a task review pending and keep the app open as it enters the final hour before its displayed expiry. The approval reminder should open that task’s review. If the bell displays **Desktop delivery failed**, click **Retry delivery** and check that the task or schedule history still has the original run.

### Gaps and verification

- Desktop is the first channel. Email and Telegram remain future adapters. The database migration starts recording new task and schedule transitions and collects still-open approvals in their final hour.
- macOS native delivery requires a code-signed Electron app. macOS click routing uses the running process. Windows uses the packaged app identity and Start Menu registration. Native presentation and click routing on both platforms, including Windows cold activation, remain unverified. [Electron notification API](https://www.electronjs.org/docs/latest/api/notification), [Electron Windows setup](https://www.electronjs.org/docs/latest/tutorial/notifications#platform-considerations)
- Root gates, typecheck, and build passed, along with the notification workspace’s typecheck and build. Overnight verification was limited to those commands.

### Jini requests

- Publish a fenced SQL adapter over the storage kernel with transactional enqueue and per-recipient delivery identity. The published `@jini-ai/infra/events/outbox` worker already owns dispatch fencing and retry.
- Expose typed task, approval, and routine outcome events that hosts can capture in the originating transaction. Provide a reconciliation port for channels with reliable delivery receipts.

## Job 9 · Hermes-style tools and messaging

### What shipped

- The [owner’s Hermes tools and messaging guide](../docs/research/hermes-tools-and-messaging.md) explains the tools and chat platforms, compares the three DIFM engines, and prioritizes shared tools and integrations.
- **Settings → Messaging** connects a dedicated Telegram bot. The app puts its token in Jini’s encrypted `secrets_vault` in `app.db`. Send a five-minute, one-time code from DIFM to the bot to authorize one private chat and sender. Unpair revokes that chat and its reply references. **Disconnect bot** also removes the vault credential.
- Tasks and schedule runs use the existing notification outbox for Telegram delivery. Telegram gets a status category or review reference. Task and schedule names, drafts, and results stay in DIFM. Telegram uses the existing notification triggers and quiet hours.
- An exact reply of **approve** or **reject** to a task review message records the decision only while that review is pending, unexpired, and current. DIFM checks the paired chat and sender again when processing the reply. Other updates are ignored and logged by reason. Approval leaves **Continue** as a separate action in Work.

### Files and commits

- `packages/messaging/` owns the channel and approval ports, pairing lifecycle, reply binding, Telegram adapter, SQLite migration and store.
- `apps/desktop/src/main/messaging-*.ts` wires polling, trusted IPC, approvals, and outbox delivery. `desktop-vault*.ts` composes the published Jini vault over a dedicated handle to the existing `app.db`.
- `apps/desktop/src/contracts/messaging.ts` and `apps/desktop/src/renderer/pages/messaging/` contain the settings contract and page. The task review card displays a reference matching its Telegram message.
- `d1f6187` · Add paired messaging and Telegram transport
- `dcf0f7f` · Wire Telegram reviews and notifications into desktop settings

### Try it

1. Create a dedicated Telegram bot with **@BotFather**. Open **Settings → Messaging**, paste its token, click **Connect bot**, then **Get a pairing code**. Copy the entire `/pair …` command into a private chat with the bot. Check for **Paired** in Settings.
2. Keep DIFM running and leave the relevant trigger on under **Settings → Notifications**, with quiet hours inactive. From **Work → Schedules**, click **Run now** on a safe existing schedule. Look for its completion category in Telegram.
3. Use a safe task that asks for review in **Work → Inbox**. Open the review and compare its reference with the Telegram message. Use Telegram’s **Reply** action on that message and type `approve` or `reject`. Open the task again to see the recorded decision. For approval, use **Continue** when ready.
4. In **Settings → Messaging**, click **Unpair**. An old review reply loses its authority. **Get a pairing code** starts a fresh pairing. **Disconnect bot** removes the saved token.

### Gaps and verification

- Telegram polls while DIFM is running. The first slice has one private owner chat. Full inbound chat, other platform adapters, and per-channel delivery history in Settings are future work. There are no unattended pay, send-on-your-behalf, or delete actions through messaging.
- The vault’s key source is `app-vault-key.hex` in the desktop profile. Jini generates it when saving the first credential.
- A send with an unknown outcome stays marked uncertain in the outbox. If DIFM stops after Telegram accepts a prompt and before DIFM records the reply reference, that review remains actionable in Work.
- Root `npm run gates`, `npm run typecheck`, and `npm run build` passed. They covered the messaging package’s build and typecheck. The package includes unrun regression cases for exact replies, unauthorized senders, expiry, and unpairing. Tests, app launches, and live Telegram verification were left for owner testing.

### Jini requests

- Publish `@jini-ai/messaging` with the channel ports and a portable paired-identity and reply-reference store. Add a reusable desktop composition for the existing encrypted vault.
- Publish an exact pending-approval decision port that records actor and channel provenance and rechecks the proposal revision atomically.
- Add recipient-level delivery receipts and reconciliation hooks to the durable notification outbox so hosts can surface and recover interrupted sends.
