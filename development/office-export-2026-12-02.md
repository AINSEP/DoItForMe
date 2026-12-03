# Office save and export · 2026-12-02

- `doc.save` commits live edits through the editor's save path and returns the stored revision. It checks both the draft revision and its stored base. `doc.export` exports that saved content as PDF, DOCX, or both.
- `deck.open` opens a specific deck by ID. `deck.save` confirms its persisted revision. `deck.export` is available to chat and renders a saved deck with the existing Slides exporter. Chat exports return Library links.
- `npm ci`, `npm run build --workspace @difm/sortable-nav`, and `npm run gates` passed.
- Browser-mode RPC on `localhost:5233` passed using disposable data. Direct command checks verified Doc save and reload, stale edit rejection, headings and links in reopened PDF and DOCX files, and a three-slide deck exported to a three-page PDF and a three-slide PPTX.
- The bundled Chromium binaries exited before navigation in this sandbox, so the UI click-through is pending. Real-engine checks are pending for the coordinator. Added `docs-save-reload` and `slides-three-page-pdf`, and strengthened the existing Doc and Slides export cases.
- The sandbox denied signals to the detached test host, PID `99135`, on port `5233`. It also denied writing the original Git worktree's index. The commit is on `codex/office-export` in a writable local clone.

## Verification (Sonnet), 2026-12-03

Checked cd1265b in a browser-mode host on port 5233 with disposable data. Chromium was Playwright's bundled build. Screenshots are in `development/office-export-2026-12-02/check/`.

- **Gates:** `npm run gates` exited 0 on cd1265b.
- **Docs UI:** Save document ("Changes saved", persists after reload) passed. Export DOCX, PDF, Markdown and HTML all downloaded. The DOCX XML, PDF text, MD and HTML all contained the typed heading and paragraph. Print preview shows an "Exported ..." status.
- **Slides UI:** Export PPTX and Export PDF are disabled while a slide edit is unsaved, and enabled after Save slide. The PPTX had the edited title and bullets on slide 2. The PDF had one page per slide. Its pages are rasterized by design, so there is no text layer. Page 1 was rendered and looked correct. Full screen and Present opened and closed.
- **Library links:** the Doc, deck and Library links in chat replies open the Doc editor, the Slides editor and the Library file dialog.
- **Chat, Claude Code (Opus 5.5), main and docked, 4 prompts each:** all passed. 0 failed tools. About 94 s and 68 s per case. The sql checks for doc.save, doc.export and deck.export passed, and the exported files had real content.
- **Chat, Codex (6.2 Sol), 4 prompts:** the docked case passed its sql checks with 1 failed tool and 3 known Jini 404s (about 294 s). The main-chat case passed with 0 failed tools and 6 known Jini 404s (about 392 s) after a goto step.
- **Evals:** `--page docs --engine claude` passed 4 of 5. `--page slides --engine claude` passed 3 of 3, with 0 failed tools and each case under 41 s.

### Fixes
- 9ad9421 Evals: the busy-chat check matched the "Stop using Slide Design" chip, so every turn that loaded an Agent Plugin ran to the case deadline. This caused the earlier slides timeouts. It now ignores "Stop using".

### Open
- `doc.read {}` straight after `doc.open` in a new turn fails ("No doc is open"; one failed tool; docs-save-reload fails on Claude, and Codex hit it once in its parallel first batch). `activeOfficeId` is fixed at turn start (`apps/desktop/src/main/views/embedded-tools.ts`). I tried recording the opened item per run (0877b81), but the read then failed with "The live document is unavailable" and added failures. I reverted it (1edf483). It needs a real fix: make `doc.open` wait until the editor is live and register as the run's active doc.
- On the main chat page, a Codex deck export also opens the deck, which navigates away from the chat. An eval turn after that needs `{ "goto": "chat" }`.
- The unsaved-state gating of the Slides export buttons is correct but silent. A tooltip would help.
