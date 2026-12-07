# R2 Tasks, Action Items and Schedules — 2026-12-06

Started at `000bb188` on `codex/refactor`, after Chat, Notes/Office and Secrets Vault. The old `packages/tasks` workspace is gone. The same package name now resolves to `features/tasks` with the five source-first and emitted ESM exports. The app registers `bindTasks` once and mounts Tasks, Action Items and Schedules on the existing Zod-checked command dispatcher. Schedules keeps its own binder and catalog. Electron IPC and browser HTTP retain their established aliases and event wires. Fourteen typed renderer calls gained parity entries for existing task and phone commands. There is no second command registry.

## What moved

| From | To |
| --- | --- |
| `packages/tasks/src`, `main/tasks` and task-runner storage, workspace and context | Feature core owns fenced attempts, step and review policy and task query filtering. Adapters own task records, references, activity, tracker staging, run context and the original SQLite storage. The app supplies installed plugins, file grants, Trash and the hosted Chat lifecycle. |
| `main/action-items` and Tasks Run draft/review commands | Feature adapters own the review queue, To-do and Meeting Decision persistence, weekly rollup and evidence matching. `./tools` owns the draft, review and source commands. The app retains Library, Notes and PDF reads and checks access to the exact source for the initiating run. |
| `main/scheduler-wiring.ts` and task-specific scheduler modules | Feature adapters own scheduled prompts, feed watches, retention dispatch, settings policy and schedule persistence bindings. `./tools` owns schedule and watch command schemas. `packages/scheduler` retains the unchanged cron engine, run/admission policy and reusable SQLite store. |
| Tasks and Task Run pages, Action Items and the shared Meeting review pane, Schedules and Watches | `./react` owns list/board controls, pagination, tracker and reference forms, details, drafts, phone queue and review UI, schedule editor, feed and run history, and the relative CSS. The app injects hooks, command access and shell components as props. The routes remain under the existing R1d page boundary. |
| Task, runner, action and schedule DTOs | Pure `@difm/contracts`, including task routes, tracker and action review schema, schedule actions and watch values. Legacy import paths forward to the canonical contracts. |
| Runner storage fixtures | `./testing` exports a transactional memory store, a real SQLite fixture and `runRunnerStoreContractTests(factory)` for ordering, attempt fences, approval and receipt state, and rollback. Production does not import testing. |

## Bridge handoffs

- **Chat and Vault**. The Tasks Run host consumes `AgentSelection`, `DesktopAgentSummary`, `ChatRunControl` and scoped run context. The phone queue consumes `PhoneRunsBridge` and the published queue and review DTOs. Chat continues to own phone execution, storage and decisions. The picker uses the app's existing scoped Vault readiness binding for Fast API. Tasks does not handle credential values or add an engine login.
- **Library, Notes and Office**. The app composes the published `OfficeNotesReader` with the existing Library/PDF grants and reader. Task backlinks, draft editing and attachments are renderer slots. Scheduled document output uses the app's existing Office creation slot. No feature-to-feature dependency was added.
- **Calendar, Meetings and Extensions**. Calendar retains task/schedule reads and the existing reviewed task due-date update. It does not give Tasks provider credentials or write access. Meetings uses the shared review pane and the same `todo` and `meeting-decision` proposals, action IDs and source grants. Tracker import and scheduled readers receive only the declared bundled plugin capabilities through the app. Task records and activity still contribute to the Dashboard through composition.
- **Notifications and settings**. The app binds the current notification outbox and delivery routing in `tasks-notifications.ts`, and binds Chat retention, Trash and public web access in `tasks-schedules.ts`. Pairing IDs, watch baselines, time zones, background preferences and the original delivery retry rules are unchanged. The existing UI-only delivery retry and its legacy parity gap are unchanged. No new gap or exemption was added.
- **Diagnostics**. The shared dispatcher owns command failure reporting. Task start, cancellation and settlement, scheduled job and delivery settlement, and watch prime/start failures report through R1d. Task source checks separate expected visibility refusals from unexpected failures. Existing run-resume, exact draft review, grants and SQLite names are retained. Host-only lifecycle and external-read grant checks remain at the existing app boundaries.

## Guard ratchets

Trusted base `bc7baabc`. This table isolates Tasks against `000bb188`. After rebasing onto Messaging and Notifications at `e2af40c2`, the same deletion-only drops brought the combined guard count from 1,253 to 1,078 and error count from 492 to 477. On the subsequent Extensions base `9e766e3f`, two of the guard drops already overlapped, so the combined allowance falls from 1,087 to 914 and errors from 439 to 424. No guard, exemption, scheduler-engine source, schema name or frozen path was changed.

| Measure | At `000bb188` | After Tasks |
| --- | ---: | ---: |
| Exact guard allowances | 1,285 | 1,110 |
| Contract impurities | 10 | 5 |
| Legacy feature imports of app-private code | 26 | 9 |
| Legacy feature-to-feature imports | 4 | 3 |
| Type-cycle directed edges | 108 | 100 |
| Runtime cycle directed edges | 2 | 2 |
| Hook injection | 753 | 626 |
| Renderer effects | 181 | 165 |
| Depth findings | 9 | 8 |
| Error allowances | 519 | 504 |
| Catch did not use its error | 375 | 367 |
| Uncataloged catch copy | 127 | 120 |
| Vague error copy | 17 | 17 |

`DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare` dropped 127 hook findings, 16 renderer-effect findings, 8 type-cycle edges, 5 impure contract imports, 17 private app edges, 1 sibling edge and 1 depth finding. The error ratchet dropped 8 ignored-error and 7 uncataloged-copy entries across task execution, Tracker, source visibility, timezone input and watch handling. All 13 frozen canvas files are byte-identical to the adopted source.

## Cloud verification

- Node 24.22.3 and pnpm 10.33.2. `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. Parity enumerated 622 routes and IPC actions before the Messaging and Notifications rebase and 632 on the combined branch, both with zero classification errors. Typechecks, renderer/main/preload builds, transport, turn-one tools, five-workspace feature conformance, both ratchets and the playbook gate passed.
- A separate frozen pnpm install built the feature and the desktop. Electron Builder 26.18.0 staged the Linux x64 directory for Electron 43.8.13. The staged executable in Node mode resolved all five Tasks exports from the ASAR with no Tasks source or workspace symlink and invoked the packaged task catalog against the SQLite adapter. Task and schedule CSS and the bundled Action Items and tracker plugin resources were present.
- A hand-check used the emitted browser host under plain Node on loopback port 53721 with a disposable profile and fixture feed. It verified auth and input rejection, task creation/read/edit, Board route, legacy list and references, draft approval, Action Item approval to a To-do, Trash visibility, phone queue read, timezone-preserving schedule save/pause/delete, watch baselining followed by a new-post run and history link, change broadcasts, and feature TSX/CSS delivery. The hand-check also passed after the Messaging and Notifications rebase and found the exact fixture watch post and run cursor in the notification inbox. It did not launch a real engine, pair a phone or access an account.
- No suites, evals or journeys ran. The pinned Playwright Chromium download was unavailable in Cloud, so the loopback check was at the browser protocol and asset level. The interactive renderer, real engine and Mac staging checks below remain with the owner.

## Owner Mac UI and chat checks

Use a disposable profile and a port other than 5176 in browser mode. Repeat the chat checks in full Chat and the docked assistant. Use a staged signed Mac app for background preferences and notification permissions.

| UI check | Exact chat prompt |
| --- | --- |
| Create and edit a To-do. Switch between the list and board, filter by type and status, change pages, then reopen the selected row from Inbox. Switch between English and Spanish. | “Create a high-priority To-do called Renew fixture due 2026-12-18. Open All Tasks in Board view, select it, and tell me its ID, its status, and which page I’m on.” |
| Add and edit an answer, domain note and fact. Attach and detach a disposable Library file and open a linked Note. Confirm that an unshared sibling cannot be read. | “Open the selected task’s references. Save the confirmed fact ‘Fixture budget is 50’ with source ‘Owner hand-check’. Show me the exact value for review. Then list the task’s linked files without opening any other file.” |
| On a tracker-enabled type, preview CSV and Markdown. Try a duplicate row, cancel one preview, then confirm a fresh preview. | “Preview this shared LIB tracker for the current task type. Show importable rows and duplicates. Import those exact rows only after I approve, then list the imported tasks.” |
| In Action Items, open Evidence and Details, approve a Meeting Decision and dismiss a To-do. Check the source link, generated task type and Trash restore. | “From the selected meeting transcript, propose one To-do and one Meeting Decision with exact quotes. Open the pending decision’s evidence. Ask for my confirmation before creating it, then ask separately before dismissing the To-do.” |
| Try the Tasks Run engine/model picker. Save a draft, decline one continuation, refresh another review, edit and approve that draft, then restart mid-run using a disposable task. | “Start only the next step of the selected task with the installed Codex model I chose. Read the current step and save a draft. Stop at the human gate. When I’m ready, show the exact pending draft and ask before editing and continuing.” |
| Open a real paired phone run from Inbox, read its transcript, deny the pending action, then stop a disposable run. Verify the same run link from a notification. | “Open my latest phone run. Read the pending review for that run, tell me its exact action, then deny it when I confirm and stop that run.” |
| Open Schedules. Create and edit a local schedule, pause and resume it, verify zone and next run, then open one history cursor. Check OS-dependent background settings without touching the real profile. | “Create a desktop-only reminder called Water fixture plants for Tuesdays at 9 a.m. America/Los_Angeles. Show and review the exact schedule before saving. Then pause it, tell me its time zone, and open its latest run if there is one.” |
| Open Watches. Save a watch against a disposable feed, check that the baseline is quiet, add a new post, run it and open its history from the desktop notification. Try the operator retry control with an existing failed delivery. | “Make a 30-minute watch for the fixture feed I shared and only match the word ‘release’. Save the baseline without an alert, then run it once after I add a matching post and open the resulting run.” |
| In Calendar read the local task and schedule entries. Update the To-do’s due date and verify the date in Tasks and Calendar. | “Show the local task and schedule entries for December 18. Move only Renew fixture to December 19. Leave provider events unchanged, then open the updated task.” |
