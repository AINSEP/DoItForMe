# Calendar polish (Savant item 25)

Base: `codex/settings-update-check` (c30849d7). No tests, builds, type checks or linters were run; the owner asked for cloud CI only.

## Changes
- Month title: `.fc-toolbar-title` may now wrap (`white-space: normal`, `text-overflow: clip`, `overflow: visible`, `min-inline-size: 0`) and the toolbar chunks may shrink, so the month name is never clipped or ellipsized at a docked width.
- Events list: dropped the `jini-btn jini-btn-ghost` classes from the row buttons so they use the same quiet, borderless row style as the To-dos list (the local `.difm-calendar-entry-list button` rules).
- Declined notice: while the event editor is open the header notice is hidden and the notice renders inside the side panel above the editor, so it cannot sit over the New/Edit event form while save errors stay visible.
- All day: the clocks were already preserved (06c0891e) with a test; extended `apps/desktop/src/renderer/calendar-editor.test.ts` with the exact reported sequence (All day on and straight back off restores 08:05 and 09:10).

## Not verified
- `apps/desktop/src/renderer/calendar-editor.test.ts` was written but not run, per the owner rule.
- The 1280 px docked layout was not hand-checked; there is no browser run in this checkout.
