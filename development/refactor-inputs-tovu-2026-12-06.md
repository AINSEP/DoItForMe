# Refactor inputs from Tovu (2026-12-06, 15:10 PT)

## Freeze until the Jini 0.7.8 host migration
Jini's canvas lanes are generalizing these files into `@jini-ai/canvas`. Don't restructure or rename them:
- `renderer/pages/design/`: BoardCanvas.tsx, scene.ts, reconcile.ts, grow.ts, board-sync.ts, canvas-guards.ts, screen-store.ts, engine.tsx, capture.ts
- `renderer/views/`: ViewCanvas.tsx, CanvasEditor.tsx, canvas-draft.ts, rebase-canvas.ts

After 0.7.8, Tovu sends a "Host migration" list, and we swap these for Jini imports.

## Port pattern (model: `@jini-ai/file-reader`)
- The core talks only to a small interface.
- Each heavy library is an adapter on its own subpath, imported statically. No `import()`, `createRequire` or try/catch around imports.
- The host injects the adapters it wants. If one is missing, it gets a typed plain-words error.

## What changes for DIFM
- **Excalidraw:** `@jini-ai/ui/sketch-editor` becomes `@jini-ai/canvas/sketch-editor` plus `/adapters/excalidraw`. There is no re-export in ui, so our imports must change.
- **GrapesJS:** becomes `@jini-ai/canvas/html-editor` plus `/adapters/grapesjs`.
- **html2canvas:** use `@jini-ai/canvas/adapters/browser-capture`, which implements agentic's `page.screenshot` port. It replaces our `capture.ts`.
- **PDF:** reading uses `@jini-ai/file-reader/pdf`. Writing stays in the host (Electron `printToPDF`).
- **better-sqlite3:** stays in the app through `@jini-ai/db`. DIFM implements CanvasStore and BoardStorePort over SQL.
- **zod:** import it directly.
- **tiptap:** Jini has no wrapper. A DIFM-side option is an EditorEngine port in `packages/editor`.
- **scheduler, messaging, mcp-oauth:** check Jini first: daemon routines, the fenced outbox, and the `@jini-ai/mcp` remote HTTP client with OAuth. Prefer deleting over rebuilding.

## Sources
- Decisions: Tovu/development/todos.md, section "Jini lane queue (owner GO 2026-12-06)".
- Briefs: Tovu session scratchpad `overnight/` (jini-deps-audit, jini-file-reader, jini-canvas-plan.final).
