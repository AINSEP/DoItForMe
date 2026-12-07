# Wave 2 Admin — 2026-12-06

The Admin slice started at `b82da4f8` on `codex/refactor`. The five source-first and emitted exports of `@difm/admin` are `.`, `./adapters`, `./tools`, `./react`, and `./testing`. The package imports no app or sibling feature. The app's existing dispatcher mounts the Zod catalog through `main/composition/slices/admin.ts`. Electron, browser RPC, and the assistant still reach the same registry. Legacy wires, renderer routes and compatibility import paths remain in place.

## What moved

| Previously in Desktop | Now |
| --- | --- |
| `main/trash/{service,sql}` and purge scheduling | Admin SQLite adapters and maintenance. The app composes the existing Chat, Library, Files, Views, Notes, Tasks, Memory, Vault, and other Trash providers. |
| `main/records/store.ts` and `main/saved-charts.ts` | Admin collection and visualization adapters. The app bridge supplies collection queries and the narrow view-pin operations. App-data transport and settings writes stay in the app. |
| `main/backups/{archive,disk,encryption,restore,schedule,service,snapshot}` | Admin backup adapters. The app keeps file picking, downloads, checked IPC aliases, and startup restore ordering. |
| `main/{command-activity,run-activity,tool-activity,tool-row-summary,dashboard,dashboard-day,workspace-setup}` and Activity/undo commands | Admin audit and activity adapters, dashboard assembly, and the Admin Zod catalog. The app observes the existing Chat attempt lifecycle and supplies dashboard queries and setup health. |
| Settings, Dashboard, Activity, Trash, and Setup/backup UI | Admin React and relative CSS, with hooks/actions injected as props. The app composes Notification, Messaging, Action Modes, Voice, Calendar and engine/credential UI contributions. R1d still encloses the routed pages. |
| Activity, Trash, charts, setup, backup, and memory DTOs | Pure `@difm/contracts`, with old app imports forwarded where needed. |

The app bridges consume the existing Contracts seams, including Chat/Phone links and setup status, Vault's `vaultKeyFiles`, `masterKeyEnv`, `mcpVaultKeyEnv` and Trash actor, Notes/Office action items, Tasks reads, Messaging/Notify's dashboard contribution, Extensions plugin metadata and renderer panels, and Documents' unfinished PDF signing surface. No provider implementation moved into Admin. Commands and expected host-only backup interactions preserve their existing exposure. The pre-existing wizard read/complete parity gaps remain, and CLI sign-in and passphrase entry remain owner actions.

`./testing` exports memory and SQLite-backed Records fixtures, a stateful memory Backup double, a real archive fixture using disposable SQLite files, and `runRecordsPortContractTests(factory)` and `runBackupPortContractTests(factory)`. Production never imports the testing export.

## Memory diagnostics

The settings-wheel menu shows the current total and opens the translated **App memory and CPU** modal with a tooltip-labelled icon button. The UI and assistant share the app-owned `diagnostics.memory.get` read command and parity entry. Jini stays pinned at 0.7.6. DIFM reuses `readDesktopMemory`, `groupMemoryMetric`, Jini's process probe and resource types, and `ResourceTable` and `useResourceReadings`. The app owns the tree attribution, checked command and summary/modal until the planned Jini replacement.

Only the host process and descendants are counted. The inventory probe is excluded by its actual PID. Electron metrics identify the main, renderer and GPU group. Browser mode identifies the local browser host but does not count an independently launched browser. Child executables, including local engines and MCP processes, appear under Child processes. Generic children are not attributed by inspecting private command arguments. Unknown readings are null/dash, RSS is marked approximate, and the high-memory threshold is 1.5 GB. CPU warns after two measured intervals at 80% or above. The UI pauses while closed or document-hidden, and failures use R1d without logging process arguments.

## Ratchets

Trusted base `bc7baabc`. Exact counts relative to the Admin start below. All 13 frozen paths are unchanged. There were no new allowances, no exemptions, and no guard changes.

| Finding | Before | After | Drop |
| --- | ---: | ---: | ---: |
| Exact guard allowlist | 784 | 710 | 74 |
| Non-injected custom hooks | 400 | 352 | 48 |
| Renderer effects bypassing the command port | 104 | 91 | 13 |
| Directed type-cycle edges | 68 | 61 | 7 |
| Legacy private-entry edges | 2 | 1 | 1 |
| Maximum nesting depth findings | 7 | 5 | 2 |
| Cognitive complexity findings | 22 | 19 | 3 |
| Error-only allowlist | 408 | 371 | 37 |
| Ignored caught errors | 302 | 276 | 26 |
| Uncataloged catch copy | 92 | 81 | 11 |
| Nonspecific error copy | 14 | 14 | 0 |

`DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare` removed exact entries. The error drops include backup validation, optional filesystem reads, automatic backups, restore rollback, Trash maintenance, activity observers, and Dashboard/Setup renderer requests. The report keeps original SQL paths, file formats and approval semantics. Shared wiring is limited to the app binder, renderer controls/contributions, workspace entries and one diagnostics parity mapping. There are no pending shell slots needed to use Admin. Views can consume the app's existing Records bridge without importing Admin adapters directly.

## Cloud verification

- After `git pull --rebase origin codex/refactor` brought in `5d9794a8`, both `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. Parity covered 652 routes and IPC actions with zero classification errors. Transport, turn-one MCP, type checking, renderer/main/preload builds, all nine feature packages, both ratchets and the 538-name playbook fixture gate passed. Admin's no-emit source configuration typechecked separately.
- Electron Builder 26.18.0 staged Linux x64 with Electron 43.8.13 from a separate frozen pnpm install at `ad4ae5e5` (before the typed Setup-health binding annotation). The packaged binary resolved all five exports inside ASAR, without feature sources or workspace links. Admin CSS was in both the package and bundled renderer. The executable's Node mode exercised SQLite record creation/edit/undo, rejected a stale undo, and invoked the packaged Trash catalog against a disposable database.
- Node 24.22.3 and pnpm 10.33.2. The disposable emitted browser host on loopback port 53733 passed checked memory RPC, unauthorized/bad-input rejection, browser root attribution, exact sampler exclusion, initial unknown CPU, measured CPU and polling cadence. An independent child-process check observed two measured intervals at or above 80% before a warning.
- The disposable browser host also passed Dashboard, Activity and setup reads, engine scan and completion, Chat Trash retention, actor audit, restore and permanent purge, chart save/rename/pin/list, plain archive download, encrypted backup, wrong-passphrase refusal, schedule change, staged restore and cancellation. A clean restart promoted a staged archive and restored the saved chart and 7-day retention over a newer 90-day setting. Settings locale, theme, font and tab wrapping round-tripped. Vite served the Admin feature TSX and CSS.
- The pinned Playwright Chromium download returned Cloud HTTP 403. The browser hand-check used authenticated loopback RPC and verified Vite delivery, not DOM interactions or real assistant turns. No test suites, evals, or journeys ran.

## Owner Mac hand-check

Use a spare Electron user-data directory and a separate browser profile on a free port other than 5176. Repeat Chat prompts in full Chat and the dock. Repeat the quick settings and memory view in English and Spanish. Use fake credentials and disposable records only.

| UI check | Exact chat prompt |
| --- | --- |
| Open Settings with the wheel. Confirm the memory summary, tooltip, keyboard opening, close/Escape, locale formatting, App and child rows, and warnings. Check idle and busy samples with an engine or MCP process running. Compare Electron to browser mode, which excludes the separate browser. | “How much memory is the app using, and what's the biggest process?” |
| Open Dashboard, follow notifications, approvals, a due task, Calendar, schedule failure, signing draft, and phone-inbox links. Return with Back. Mark a notification read and check count changes. | “Open the Dashboard. Tell me what needs attention now, mark the fixture notification read, and open the due task named Admin Fixture.” |
| Exercise Activity's attempts/gaps, filters and pagination. Perform an assistant mutation with an inverse. In the same chat request the undo target, apply the inverse, then repeat after a manual edit makes it stale. | “List my changes from today and show me the latest undo target in this chat. If it is the fixture change, undo it and tell me what was skipped.” |
| Open Trash audit, exercise filters via chat, restore a disposable Chat/Library/Files/Views item and verify its links. Cancel then approve permanent purge of a separate item. Compare before/after retention and verify Vault restore remains owner-only. | “Find the deleted item named Admin Fixture, show its deletion audit, and restore just that item. Propose permanently deleting Admin Purge Fixture and wait for approval.” Then “Set Trash retention to 7 days and confirm the new policy.” |
| In Workspace, create a plain and an encrypted backup. Download each, test a wrong password, cancel staging, then stage and restart the disposable profile. Verify the fake credentials survive only encrypted restore, interrupted restore rolls back, and the three existing key filenames still resolve. | “Create a local workspace backup without credentials, list saved backups, and set automatic backups to weekly.” |
| Run Setup again, rescan engines, open/dismiss the private key dialog, choose recommended plugins, change language, and finish with or without the sample. Confirm Notification, Messaging, Voice and Action Mode controls still open from Settings. | “Check which local engines are installed or signed in, then open Settings and show me how to change the workspace language.” |
| Save a chart, rename, duplicate, pin, trash and restore it. Reopen the pinned view and check that editable records still enforce revisions. | “Save my current chart to Playground, rename it Admin Fixture Chart, and pin it as a page.” |

Keep later Vault migration serialized with restore/promotion and rollback. No key filenames, `DIFMBAK1` layout, encryption parameters, schema migrations, collection tables, or retention policy were changed in this wave.
