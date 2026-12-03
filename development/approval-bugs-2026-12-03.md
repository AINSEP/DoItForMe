# Approval and active Office editors · 2026-12-03

- Renderer IPC and UI handlers set a renderer origin. The chat and MCP bridges set an AI-run origin. The registry requests approval for AI-run external and destructive commands. Both paths retain the original risk in the operation log.
- A proposal binds to its input and its command's target revision. Unrelated writes no longer invalidate it. An approved action still fails if its reviewed target changes. Profile fact writes now check the fact's key.
- A reversed keyboard drag skipped the dragged row's original position and could persist a reorder. The original position is a valid destination when reversing. Plain sidebar clicks did not reproduce the reported swap.
- `doc.open` waits for the renderer to answer from the requested editor before recording it as the active document for the run. `deck.open` sets the default for `deck.get`, `deck.save`, and `deck.export`. Slides reads use the persisted deck.
- `doc.export` saves the exact live draft when the current run edited it from a clean saved revision. This includes the requested edit in the export. Persisted suggestions retain the document review flow. Export reports their count and recent edit types and offers review or acceptance before generating a file. Drafts containing other unsaved edits require a save first.
- Existing typed commands cover the affected controls. Updated route parity for plugin toggles, Library exports, Docs, and Slides.

## Verification

`npm ci`, `npm run build --workspace @difm/sortable-nav`, and `npm run gates` exited 0.

Playwright MCP, bundled Chromium, port 5271, disposable workspace. Reviewed screenshots in all four theme and width combinations across the flows. [Screenshots](approval-bugs-2026-12-02/)

| Control | Result |
| --- | --- |
| Library **Next** | Pass. With 500 seeded documents, each page held 24 single-line rows. The second page loaded a different set of rows. |
| Library file **Save a copy** | Pass. The download matched the imported bytes and displayed “Copy saved.” Zero approval cards. |
| Action Items switch | Pass. Enabled and disabled from Agent Plugins. Zero approval cards in both directions. |
| Sidebar navigation and keyboard drag | Pass. Clicks and a reversed drag recorded zero moves. A deliberate drop swapped Schedules and Memory and recorded one move. |
| Docs **Save document** and file menu | Pass. DOCX and PDF downloaded. DOCX contained the saved text and the PDF reopened with one page. |
| Slides **Save slide**, **Export PPTX**, and **Export PDF** | Pass. Export controls became available after saving. PPTX contained the edited subtitle and the PDF reopened with one page. |

A registry smoke check passed for trusted renderer origin, an AI request that supplied a spoofed origin, an unrelated sidebar and record write during approval, and stale-target rejection.

An Office smoke check with a simulated renderer verified the readiness wait, empty-input Doc read and insert, DOCX contents, preservation of other unsaved changes, the pending-suggestion response, and `deck.get {}` after `deck.open`. A simulated request in Chromium read the mounted editor and was rejected when addressed to another route.

Added five scenarios in `evals/scenarios/approval-bugs.json`. The scenario loader accepted them. Real-engine turns remain for the coordinator. No evals or automated test suites were run.
