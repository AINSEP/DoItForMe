# Office save and export · 2026-12-02

- `doc.save` commits live edits through the editor's save path and returns the stored revision. It checks both the draft revision and its stored base. `doc.export` exports that saved content as PDF, DOCX, or both.
- `deck.open` opens a specific deck by ID. `deck.save` confirms its persisted revision. `deck.export` is available to chat and renders a saved deck with the existing Slides exporter. Chat exports return Library links.
- `npm ci`, `npm run build --workspace @difm/sortable-nav`, and `npm run gates` passed.
- Browser-mode RPC on `localhost:5233` passed using disposable data. Direct command checks verified Doc save and reload, stale edit rejection, headings and links in reopened PDF and DOCX files, and a three-slide deck exported to a three-page PDF and a three-slide PPTX.
- The bundled Chromium binaries exited before navigation in this sandbox, so the UI click-through is pending. Real-engine checks are pending for the coordinator. Added `docs-save-reload` and `slides-three-page-pdf`, and strengthened the existing Doc and Slides export cases.
- The sandbox denied signals to the detached test host, PID `99135`, on port `5233`. It also denied writing the original Git worktree's index. The commit is on `codex/office-export` in a writable local clone.
