# Studio › Views: New | Saved | Samples (2026-12-09)

Owner ask: "I don't even know what I'm looking at here, and this is my app."

## What changed
- Views now opens with one sentence explaining what a view is, then three tabs:
  - **New:** "Start a blank view" (opens the editor) or "Browse samples". A loaded sample or draft opens here with an "unsaved copy" hint and Save to Views.
  - **Saved** (default): a thin list with a pinned badge and a Move to Trash icon button per row. Trashing shows a toast with Undo. The empty state points to samples, New and the assistant.
  - **Samples:** 4 read-only examples, each with a one-line purpose: Tasks due this week, Today at a glance, Overdue tasks and Weekly review checklist. "Use this sample" puts an editable, unsaved copy into New; the sample itself never changes.
- Routes: `#/views?tab=new|saved|samples` and `#/views?tab=new&view=<id>`. `views` sections were added to `pageSections`.
- Spanish strings for everything new are in `views-i18n.ts`. All styles use Jini variables.

## AI parity (iron rule)
- New commands: `view.samples.list` (read) and `view.samples.load {sample, save?}` (local-reversible). Both are in the registry, `renderer-command.ts`, the parity JSON and the MCP keywords, with schema-valid examples.
- Reused commands: `view.list`/`page.list` (saved list), `page.manage` save/trash/open, `view.delete`, and `navigation.open {page:"views", item, tab}`.
- Bug found by the chat check and fixed: `navigation.open` could not select an unsaved draft, because the view entity lookup only searched saved views (`page-entities.ts`). It now also accepts drafts. An agent sees only drafts owned by its own chat.
  Root: the view entity lookup used `store.list()`, which returns only saved views; layer is app.
- The `view.samples.load` description first named `view.save`, which is UI-only. It now names `page.manage {action:"save"}` and says not to load the sample again.

## Checks run
- `node --test apps/desktop/src/main/view-samples.test.ts`: **6/6 pass**. Covers valid drafts, the list shape, an unchanged sample after load, agent ownership, `save: true`, the example, and draft lookup scoping.
- Browser hand-check, port 5197 with a throwaway seeded data dir: 9/9 steps pass with no page errors (tabs, samples, load, Edit canvas, save, open saved, trash and Undo, blank-view dialog, hash routes).
- Real chat with Codex GPT-6.2 Sol, through the dock:
  - List samples: pass.
  - Load Overdue into New: the copy loaded, but it was not selected. This was the bug above.
  - Save: the first run saved a second copy (`save: true`) instead of the first one. After the fix, "Today at a glance" loaded and opened in New, and was saved in place with `page.manage` (same id, `saved=1`).
  - List saved views: pass. Open East Ramp Readiness: pass. Delete Overdue: pass (moved to Trash).
- `journeys/sections.mjs`: the views step now covers copy sample → save. It passes `node --check` but was not run.
- Not run, per the rules: typecheck, lint, gates, the full suite.

## Notes / owner decisions
- "Files by folder" and "Recent PDFs" samples are not possible yet. View sources cover only tasks, calendar, params and records.
- In the save run, Jini's `describe_tool` failed twice before the model found `page.manage`, probably because it asked for the UI-only `view.save`. Worth a look on the Jini side; it is not fixed here.

Screenshots are in `development/handchecks/views-tabs/`:
- before: `before-views.png`
- after: `after-saved.png`, `after-samples.png`, `after-new-sample.png`, `after-new-empty.png`, `after-saved-open.png` and `after-trash-toast.png`
- chat: `after-chat-1..6.png` and `after-chat-fix-1..2.png`
