# Independent Cloud check · December 3, 2026

Started from `integrate/overnight-1203` at `3d7df50233db0a6a3c4ffc351cdc0b6387d757bd`, 110 commits ahead of `origin/main`. The work is on `cloud/overnight-check`. The base for review is `integrate/overnight-1203`.

## Setup and gates

| Command | Exit | Observation |
| --- | ---: | --- |
| `bash scripts/codex-cloud-setup.sh` | 127 | Debian 13 Cloud image has no `sudo`. The script stopped before installing system packages or running npm. |
| `npm ci` | 0 | Clean workspace install with writable npm and Electron caches. Node 24.22.3, npm 11.19.1. |
| `npm run build --workspace @difm/sortable-nav` | 0 | Built from the starting branch after the clean install. |
| Initial `npm run gates` at `3d7df50` | 0 | **567 routes and IPC actions, 0 classification errors.** Translation check, lint, type checks and build passed. |
| `npm run gates` at `4263fe7` | 0 | Same parity count and zero classification errors after the Tasks and browser tab fixes. |
| Final `npm run gates` at `3347f80` | 0 | **567 routes and IPC actions, 0 classification errors.** Translation check, lint, type checks and build passed. Vite reported a non-blocking chunk-size warning. |
| `npx --no-install playwright-core install chromium` | 1 | Cloud proxy returned HTTP 403 for the pinned Chromium download host. |

Started browser mode through `npm run dev` on [http://localhost:5300](http://localhost:5300) with a throwaway data directory. The hand-check used a scratch `playwright-core` 1.65.2 script and Debian Chromium 156.0.8078.79 in headless mode. Headless mode worked without a virtual display. The fixtures were synthetic and included 112 To-dos, 47 source-linked proposals, two text files and one generated audio take. Fixture setup used the local app bridge and disposable SQLite records. Browser actions went through the app UI. No automated suite or eval ran.

## Browser hand-check

| Page | Control | Result | Observation |
| --- | --- | --- | --- |
| Chat | Main chat, draft, search, hide and restore conversations | Pass | Typed a draft, searched the restored sidebar and opened a synthetic conversation and message deep link. |
| Chat | Assistant side panel from Action Items | Pass | Opened the panel, typed a draft and closed it with Action Items still open. |
| Meeting | Start, timer, Stop, Library and transcription dialog | Pass | A generated Web Audio tone drove MediaRecorder. Stop ended the track and saved one 3,714-byte Opus WebM. Opened the file in Library and inspected the transcription provider chooser. |
| Meeting | Discard, Decline and confirm | Pass | Decline kept the second take live. Confirm cleared the recording and ended the track. The disposable Library held one recording in total. |
| Action Items | Next and Previous, Evidence, Details, approve and dismiss | Pass | Paged 47 proposals as 1–20, 21–40 and 41–47. Read the timestamped quote, owner and due date. Approved a To-do and a Meeting Decision and dismissed a third proposal. |
| Action Items | Proposal Details with Settings open in a second browser tab | Fail → Pass | Details originally redirected both tabs. After the fix, only the originating tab opened proposal Details and the other stayed on Settings → Language. |
| Tasks | List pagination, priority icons, detail and Back | Pass | Advanced from 1–50 to 51–100 and returned. High, normal, low and no priority had distinct accessible names. Opened a To-do, created and edited another fixture and exercised Back. |
| Tasks | Engine and model picker | Pass | Selected Codex CLI and GPT-6.2-Sol in the To-do detail. Opened the edit and Trash confirmation and dismissed the latter. |
| Tasks | Board, List and page arrows at compact width | Fail → Pass | The board originally grew to 2,190 px and pushed the controls off-screen. At 1024 × 700 the controls now fit in the 726 px workspace and the board scrolls horizontally within it. |
| Calendar | Month, Week, Day, List, Next, Previous, Today, Events and Sources | Pass | Week advanced from Nov 29–Dec 5 to Dec 6–12 and returned. Today restored December in Month view. Also exercised Refresh. |
| Calendar | Long titles and crowded day popover | Fail → Pass | The original popover clipped the long title and close control. The title now wraps in the popover, its full tooltip remains available, and the close control worked at both viewport sizes with the assistant open and closed. |
| Docs | New, edit, save, reload, export DOCX and PDF | Pass | Reload showed the saved sentence. The 19,910-byte DOCX had the sentence in `word/document.xml`. The 8,002-byte, one-page PDF returned the same sentence with `pdftotext`. |
| Slides | New, rename, undo and present | Pass | Undo restored the original deck title. Presenter displayed the title slide and closed with Escape. |
| Slides | Export PPTX and PDF | Pass | Opened the 45,489-byte PPTX archive and verified its slide title in XML. Rendered the 15,348-byte, one-page PDF and visually matched the title and design. |
| Folders | Open folder, open two items, Back | Pass | Each fixture showed its own text in the single Viewer tab. Back returned to the same folder. |
| Library and Media | Open, File details, Actions, Download file, type tabs and filters | Pass | The download matched all 53 fixture bytes and showed “Copy saved” with no approval card. Opened the available type tabs and entered and cleared fake filters. |
| Plugins and Agent Plugins | Toggle Action Items off and on, enable Meetings, visit sections | Pass | Both Action Items toggle states persisted with no approval card. Meetings enabled and its Decision approval worked. Opened Installed, Downloaded, Add a plugin and Marketplace. |
| Schedules | New reminder, edit, Settings, Run history, run detail | Pass | Saved a future one-time local reminder as Paused and saw no runs for it. A second model-free fixture provided a history row and working run detail. |
| Activity | Tool and principal fields, Source, Risk, Approval, Outcome, Apply, Clear, Attempts and Tool gaps | Pass | Applied fake text and select filters, verified the empty result and confirmed Clear reset the controls. Switched between both views and used Refresh. |
| Settings | All 12 tabs, wrapping, English and Spanish, setup wizard | Pass | Each tab selected and rendered its panel. At 1024 × 700 wrapping reduced horizontal scroll from 1,365 px to its 726 px container. Switched English → Spanish → English. Traversed the five setup steps and used Back and Finish. |
| Other routes and tabs | Inbox, PDFs, Sheets, Design, Views, Custom, Memory, Playground, Skills, Integrations, Secrets and Trash | Pass for exercised controls | Opened a synthetic phone run, imported and rendered a PDF and switched its signing tabs, opened a new workbook canvas, created a quick note, board and pinned view, saved a memory and chart, opened the add-on tabs, exercised the Secrets field mask, and restored a fixture from Trash. |

Visited all **119 route patterns** listed separately from IPC actions in the parity manifest, using synthetic IDs for detail routes. Ran the sweep at **1024 × 700** and **1440 × 900**. Reviewed screenshots of the primary pages and the interaction captures at both sizes. The final route sweeps and the targeted rechecks produced zero Chromium console errors, uncaught page exceptions or failed HTTP responses. An initial probe with a folder ID in the legacy file-viewer route returned the expected “item unavailable” response. Rechecked that route with a valid Library item ID.

## Fixes

- `9dc3963` constrains the Tasks grid so List, Board and pagination stay within the workspace. [tasks.css](../apps/desktop/src/renderer/pages/tasks/tasks.css)
- `4263fe7` scopes browser IPC command navigation to the requesting tab using its existing authenticated sender. Verified the originating and observing tabs after a fresh browser-host build. [Command service](../apps/desktop/src/main/commands/service.ts) · [Service wiring](../apps/desktop/src/main/local-services.ts) · [Browser host](../apps/desktop/src/web-host/index.ts)
- `3347f80` bounds the Calendar popover, wraps long event titles and keeps the close control inside the pane beside the assistant. [calendar.css](../apps/desktop/src/features/calendar/renderer/calendar.css)

## Remaining checks

- **Owner check** for real Claude Code, Codex and Antigravity turns, including launching the selected task engine. The app’s engine and model selectors were exercised without sending a request.
- A physical microphone, provider transcription, Google Calendar create/edit, external plugin or MCP connections, live phone messages and native notification delivery require connected services, accounts or devices. Google Calendar’s New event button was disabled in this profile.
- The Cloud image could run the browser build but could not run the setup script’s privileged OS package installation or download the pinned Playwright browser. Native Electron, desktop packaging and signing, and native Office application rendering remain unchecked. Office export verification used package XML and PDF content and rendering.
- The control table covers the observed interactions. Other editor combinations, integrations, credential saves, package installs, and permanent Trash deletion remain outside the completed interaction coverage.

## Screenshots

- [Chat](cloud-check-2026-12-03/chat-1440.png) · [Discard dialog](cloud-check-2026-12-03/meeting-discard-1024.png) · [Proposal details](cloud-check-2026-12-03/action-items-1024.png)
- [Task picker](cloud-check-2026-12-03/tasks-picker-1024.png) · Tasks board [before](cloud-check-2026-12-03/tasks-board-before-1024.png) and [after](cloud-check-2026-12-03/tasks-board-1024.png)
- Calendar popover [before](cloud-check-2026-12-03/calendar-more-before-1024.png) and [after with assistant open](cloud-check-2026-12-03/calendar-more-1024-dock.png)
- [Saved Docs edit](cloud-check-2026-12-03/docs-1440.png) · [Slides presenter](cloud-check-2026-12-03/slides-present-1440.png) · [Downloaded Library item](cloud-check-2026-12-03/library-download-1024.png)
- [Paused reminder](cloud-check-2026-12-03/schedules-1024.png) · [Spanish Settings with wrapped tabs](cloud-check-2026-12-03/settings-es-1024.png)
