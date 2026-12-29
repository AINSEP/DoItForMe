# Jini 0.7.62 upgrade

Branch `claude/jini-0.7.62`. Every `@jini-ai/*` dependency is at 0.7.62 from public npm, and the lockfile resolves only that version.

## App changes

- Full CLI access and delete cards: every run with access already got Jini's approval ports, so 0.7.62's new refusal does not apply. A run with no chat window now shows its card on the app's approval queue, and a phone run asks on the phone. Before, it was refused unasked.
- Approval card: the 560px start height is gone. The test opens Details and checks that the frame grows until nothing is left to scroll.
- PDF viewer tools use `ToolRow` from `@jini-ai/office/editor-toolbar`. Find and Sign stay in view; other tools move into "More tools" when the viewer is narrow.
- Folder tiles in the Files grid are Jini's `FolderTile`. File tiles keep their own thumbnail.
- Memory and CPU uses `ResourceMonitorDialog`.
- `draftStorage` (new chat prop) is reviewed; the app passes none.
- Exports maps: nothing in the app lists a Jini package's export keys, so no change.
- Sidebar drag label tests pass unchanged.

## Jini gaps

- JINI GAP: `ResourceMonitorDialog` has no place for a total or notes, so the dialog no longer shows total app memory or the two notes on what is counted and how CPU is measured. The total stays on the App memory row in Settings.
- JINI GAP: `FileTile` takes no preview picture, so file tiles with thumbnails stay the app's own.
- JINI GAP: `ResourceMonitorDialog` and `FolderTile` take no title or data attributes; the app sets the title through `useTHook` and finds the tile by its class.

## Not switched

The slide editor's header keeps the app's row. Its tools hold open dialogs, which `ToolRow`'s overflow menu would unmount.

## Ran

In the cloud container with Node 24: gates, guard fixtures, the full test suite and tool coverage. The preinstalled Chromium stood in for the pinned revision. Folder tiles, the memory dialog and the PDF tools were looked at in the built browser app with a throwaway data folder.

No real Claude Code or Codex login, no macOS or Windows run, and no packaged build.
