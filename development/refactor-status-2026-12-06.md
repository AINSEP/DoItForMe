# Refactor and open work: status (2026-12-06, 15:35 PT)

Branch: `codex/refactor` (worktree `DoItForMe-refactor`), pushed. The owner OKs pushes to this branch; main still needs an OK.
Plan: `refactor-master-plan-2026-12-06.md`. Codex review: `refactor-plan-review-2026-12-06.md` (APPROVE WITH CHANGES). Job briefs: `codex-jobs/refactor-*.md`.

## Refactor jobs
| # | Job | What it does | Status |
|---|---|---|---|
| R0a | security | Skills can't run arbitrary programs or reach key files/DBs; links must be http/https; explicit dev port, never 5176; delete 2 dead files | **running** |
| R0b | guards | Cognitive complexity 10, nesting 3, no empty catch, boundary and cycle checks, hook-injection and why-comment checks, file-size report; every check starts from a baseline of today's debt that may only shrink | next |
| R1a | contracts | Move the nav model and the translations main needs into contracts; break import cycles; move shared UI to `renderer/shared` | queued |
| R1b | composition | Split `local-services.ts` into per-feature bind files; one IPC helper; move Google Calendar to its plugin; one start API for both hosts | queued |
| R1c | commands | One way to register commands; parity checker learns the new form; remove ajv | queued |
| W2 pilot | library-media | First feature slice, to prove the pattern | queued |
| W2 | chat, secrets-vault, messaging-notify, tasks, notes-office, documents, views-design, extensions, admin | The remaining slices, in the order the review set | queued |
| W3 | storage, Jini UI | One transaction helper and Jini db migrate; swap in Jini Memory, Skills, MCP, FileDrop, mentions, notifications, schedule picker and charts | queued |
| W4 | after Jini 0.7.8 | `@jini-ai/file-processor` (reading and writing), daemon routines, fenced outbox, Jini OAuth/MCP, Jini navigation, canvas host migration, App shell split | waiting on Jini |

## Decisions made today
- **Files:** Tovu builds `@jini-ai/file-processor` (owner-approved) for 0.7.8, covering reading (pdf, docx, xlsx) and writing (pdf incl. merge, pptx, docx). Until it ships, DIFM uses local ports shaped the same way. sharp and pdfmake stay local.
- **playwright-core stays,** for the user's-browser path (AINSEP plus the Chrome plugin). Slide capture moves to Electron capturePage.
- **The 13 canvas files are frozen** until Jini's canvas package ships.
- **Slices stay inside** `apps/desktop/src/features/<f>`; promote one to a package only when a second user needs it.

## Other open work
- **UI pass** (Settings → AI agent, chat header): merged into main locally. Visual check pending.
- **Cloud check of fixes-batch:** waiting on the internet-access Accept (owner: later).
- **Stickies PR #11:** not merged. The owner hasn't decided whether to merge it or give it a nav item.
- **Hard tests** (12 new plus 20 existing) on Codex, then Gemini: after the cloud check.
- **Jini 0.7.8 (Tovu):** bug batch, approval cards, file-processor, canvas, navigation. When it publishes, move to 0.7.8 and run npm install in main.
- **Old worktrees to delete:** ainsep, lane-a, compare, slides, folders, evals, uipass.
