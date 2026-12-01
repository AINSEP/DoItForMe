# DIFM integration hand-check · 2026-12-01

The macOS walkthrough used the `codex/integrate` worktree, `.difm-dev-data` for Electron and both databases, and Vite on port 5177. I drove the app over its local DevTools connection. I ran `npm run gates`, `npm run typecheck`, and `npm run build` before each integration commit. No automated test suites ran. The integration stayed local. The isolated Electron and Vite processes were stopped by their exact PIDs, and ports 5177 and 9317 were clear. The resumed walkthrough restricted the copied build to Claude Code, Codex, and Gemini via Antigravity (`agy`).

## Integration

- Merged PDF, lane A, lane B, and lane C in that order. Kept the Notes-linked documents route alongside Library Media, Documents, and Sheets. Kept the Secrets-backed MCP and bundled Higgsfield OAuth paths. Task-run scope guards also cover the merged tool registry.
- Fixed the fresh-profile startup failure by creating the MCP source tables before preparing credential lookups. The app schema runs Tasks, Secrets and MCP before Library and PDF migration, then opens chat history, memory, notes, schedules, messaging, and notification triggers. The merged features use additive schemas and separate migration markers. Existing recorded identifiers were preserved.
- Fixed hybrid IRS forms that have editable AcroForm widgets and Adobe usage rights. Drafts use the AcroForm and discard the source's usage-rights signature. Certification and applied signatures still block editing. Inspections expose text field length limits.
- Wired the full and docked composers to the Library. Files retain chat-linked references. Codex receives image files, Claude Code receives structured image blocks, and OpenCode receives file flags. PDF drafts stay linked to the chat. The Word reader reuses the bounded desktop extraction adapter.
- Fixed the Univer worksheet lifecycle when React mounts or disposes a nested root. Corrected validation of HTTP and HTTPS source links on chat surfaces. [Univer React integration](https://docs.univer.ai/guides/sheets/getting-started/integrations/react)
- Added public GET and weather tools, native search configuration for the three scoped engines, and persistent A2UI updates. Unit-only updates use stored weather data and round only at display time. GET validates every redirect and pins approved DNS answers for the connection. It logs request origins and response status, with a 12-second deadline and a 512 KiB download limit. [NWS API](https://www.weather.gov/documentation/services-web-api) · [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api)
- The selected CLI contracts are documented in the Codex SDK, Claude Code's programmatic interface and vision guide, and OpenCode's CLI and web search docs. [Codex SDK](https://github.com/openai/codex/blob/main/sdk/typescript/src/exec.ts) · [Claude Code](https://code.claude.com/docs/en/headless) · [Claude vision](https://platform.claude.com/docs/en/build-with-claude/vision) · [OpenCode CLI](https://opencode.ai/docs/cli/) · [OpenCode web search](https://opencode.ai/docs/websearch/) · [Antigravity headless mode](https://antigravity.google/docs/cli/headless/)

## Desktop walkthrough

| Check | Result | What I observed |
| --- | --- | --- |
| Isolated startup | Pass | Started on port 5177 with separate `app.db` and `chats.db` after the MCP schema fix. |
| Full chat file selection, drop, paste | Pass | The native paperclip chooser selected a CSV. The composer also accepted eight PDF files through its file input, a dropped CSV, and an image paste event. |
| Dock file selection, drop, paste | Pass | Attached DOCX and XLSX, dropped CSV, and pasted a screenshot. The message persisted all four files. The dock’s native chooser also opened and imported a CSV. |
| Screenshot vision | Pass | Codex transcribed the actual note sentence from the screenshot and described the visible workspace. |
| DOCX, CSV, XLSX tool access | Pass | `library_get` read the DOCX. `sheet_inspect` returned the two columns and two data rows for each spreadsheet fixture. |
| Library | Pass | Imported PDFs and spreadsheets appeared in Documents. The Library retained the image attachment. |
| Notes | Pass | Created and saved a rich-text note and reopened its detail. |
| Action Items | Pass | Opened the review page. |
| Schedules | Pass | Created a retention schedule, ran it, verified success and zero removals, and paused it. |
| Notifications | Pass | The successful manual run reached the in-app bell. |
| Settings → Messaging | Pass | The Telegram connection page loaded with the connect action. |
| Secrets | Pass | The encrypted Secrets management page loaded on the empty isolated profile. |
| Codex CLI | Pass | Replied in chat, handled the screenshot, and used the document tools. |
| Claude Code | Pass | Replied in chat after changing the runtime. |
| Gemini via `agy` | Pass | Switched the runtime in the app and got a reply from Gemini 4 Hydrogen Low. The CLI startup event listed the native `search_web` tool. |
| OpenCode | Superseded | The owner replaced this check with Gemini via `agy`. The prior desktop run hit a provider usage limit and was stopped. |
| Public GET rejection | Pass | The request adapter rejected a loopback URL with an alternate IPv4 spelling. |
| Sheets editor | Pass | Opened a CSV and viewed the worksheet cells. Fixed Univer mounting and cleanup for React's nested root lifecycle. |
| LA forecast and chart | Pass | The NWS-backed reply drew five day tiles with conditions and precipitation chances, plus a Recharts high/low temperature line chart. |
| Celsius in place | Pass | Follow-up unit changes updated the same surface ID in the original reply. The chat kept one card and five tiles. |
| Weather temperature precision | Pass | Applied the new temperature conversion to the recorded NWS surface using the scoped tool handler. The Fahrenheit round trip recovered all ten original values and kept the source URL. A Codex turn in the rebuilt app then used the unit-only tool input and updated the original visible card. |
| Celsius after reload | Pass | Reloading the app restored the updated Celsius temperatures and chart under the original conversation and surface ID. |
| A2UI pie chart | Pass | The actual reply drew two SVG sectors and labeled them Red 2 and Blue 3, using the illustrative inputs in the prompt. |

## PDF walkthrough

The eight public source bytes are in `packages/pdf/fixtures/real/`. The agent inspected all eight from a single chat and saved drafts in the isolated Library. I opened the drafts and the four remaining sources individually in the viewer. Every field entered was for hand-checking. The private Desktop file was opened from its original location using the same PDF adapters and a memory-only canvas.

| PDF | Chat attachment | Inspect | Fill and draft | Viewer | Extract |
| --- | --- | --- | --- | --- | --- |
| IRS W-9 | Pass | Pass, 6 pages | Pass, 3 fields in `irs-w9-filled.pdf` | Pass, draft | Pass |
| IRS W-4 | Pass | Pass, 5 pages | Pass, 3 fields in `irs-w4-filled.pdf` | Pass, draft | Pass |
| IRS 1040 | Pass | Pass, 2 pages | Pass, 3 fields in `irs-1040-filled.pdf` | Pass, draft | Pass |
| USCIS I-9 | Pass | Pass, 4 pages | Pass, 3 fields in `uscis-i9-filled.pdf` | Pass, draft | Pass |
| California DMV REG 343 | Pass | Pass, encryption detected | Blocked, encrypted | Pass, rendered without an open password | Blocked, encrypted |
| NWS report | Pass | Pass, 4 pages and zero form fields | Blocked, no form fields | Pass | Pass |
| National Archives scan | Pass | Pass, 2 image-only pages | Blocked, no form fields | Pass | Blocked, no text layer |
| Mozilla password-protected sample | Pass | Pass, encryption detected | Blocked, encrypted | Blocked, password required | Blocked, encrypted |
| Owner Desktop form, in place | Skipped to keep the original out of Library | Pass, locally | Pass in memory, 3 fields. Disk draft skipped | Pass, page rendered in memory | Pass, locally |

The owner file, its field values, and images of it are absent from the repository and screenshots.

Public sources. [IRS W-9](https://www.irs.gov/pub/irs-pdf/fw9.pdf) · [IRS W-4](https://www.irs.gov/pub/irs-pdf/fw4.pdf) · [IRS 1040](https://www.irs.gov/pub/irs-pdf/f1040.pdf) · [USCIS I-9](https://www.uscis.gov/sites/default/files/document/forms/i-9.pdf) · [California DMV REG 343](https://www.dmv.ca.gov/portal/file/application-for-title-or-registration-reg-343-pdf/) · [NWS report](https://www.weather.gov/media/notification/pdf_2023_24/scn24-50_removal_of_digital_projects_from_forecast.pdf) · [National Archives scan](https://www.archives.gov/files/founding-docs/declaration-of-independence.pdf) · [Mozilla sample](https://raw.githubusercontent.com/mozilla/pdf.js/master/test/pdfs/pr6531_1.pdf)

## Screenshots

Screenshots are local in `development/handcheck-2026-12-01/`.

- Navigation and workflows. `01-chat.png`, `02-notes.png`, `03-action-items.png`, `04-schedule-run-paused.png`, `05-notifications.png`, `06-messaging.png`, `07-secrets.png`, `08-claude-reply.png`, `09-gemini-agy-reply.png`.
- Attachments and Sheets. `10-paperclip-pdfs.png`, `11-full-drop-paste.png`, `12-library-documents.png`, `13-sheets-csv.png`, `14-dock-attachments.png`.
- Weather. `15-weather-fahrenheit.png`, `16-weather-celsius.png`, `17-weather-reloaded.png`, `19-weather-unit-tool.png`. Pie chart. `18-pie-chart.png`.
- PDF viewer. `pdf-irs-w9-filled.png`, `pdf-irs-w4-filled.png`, `pdf-irs-1040-filled.png`, `pdf-uscis-i9-filled.png`, `pdf-dmv-reg343.png`, `pdf-nws-report.png`, `pdf-scanned.png`, `pdf-password-protected.png`.

## Remaining limitations

- Windows was not available for a desktop walkthrough. The PDF viewer requires an open password for the protected Mozilla sample. Editing encrypted PDFs and OCR for scanned pages remain unsupported.
- The scoped bridge currently covers Codex CLI, Claude Code, and OpenCode. Aider and Antigravity appear in the picker when installed. They have no isolated host-tool delivery with the current published Jini integration. Antigravity replied and advertised native search during the walkthrough. An isolated workspace MCP entry did not appear in `agy mcp list` on version 1.5.21. [Antigravity MCP configuration](https://antigravity.google/docs/cli/mcp/)

## Jini change requests

- Publish a desktop attachment resolver over opaque, run-authorized Library references. Expose staged upload and persisted preview ports in ChatPane and native OpenCode file delivery alongside the existing Codex and Claude Code paths.
- Let the host expose a tool catalog filtered to the active run at both discovery and invocation. Hide daemon-only helpers when the host has no route for them. A Codex document turn received HTTP 404 from `check_messages` while the requested document tools succeeded.
- Provide a persistent A2UI surface projection keyed by conversation and surface ID. Deliver later updates to the original message and replay the projection after reload. Preserve the mounted view when the update succeeds so local controls keep their state.
- Publish per-run MCP isolation for Antigravity and host-tool delivery for engines without a native MCP client. DIFM can use these capabilities without changing personal CLI configuration.
- Standardize desktop profile environment propagation, including explicit OpenCode XDG directories, without inheriting credentials from the launcher's shell. Surface provider failures promptly. The Big Pickle guest model logged a free-usage limit while the desktop kept showing a running turn.
- The overnight handoffs contain additional requests for the curated memory, Library, Sheets, durable task, scheduler, notification, messaging, and OAuth adapters. [Lane A](overnight-2026-12-01-lane-a.md) · [Lane B](overnight-2026-12-01-lane-b.md) · [Lane C](overnight-2026-12-01-lane-c.md)
