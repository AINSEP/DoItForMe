# Merge d5c0ea32 + FFmpeg removal review (range bc7baabc..4c94a688)

Read-only review using git diff, show and grep only. No tests, builds or app runs.

## Verified findings

None at critical, high, medium or low severity.

## What was checked and found intact

### Merge d5c0ea32 (main 92c56c21 into refactor aa37e65e, base 7391a9ae)
I compared every main-side commit since the base (bac4a564 through 1b3b994f) with where its code lives at 4c94a688.

- **AINSEP browser isolation (bac4a564)**
  - Ported to the same behavior in apps/desktop/src/main/ainsep/{run,service}.ts and plugins/agent/ainsep/{companion,run-config}.mts (the import cycle is reversed but the behavior is the same).
  - desktop-chat-main.ts has the `runMcp` fixture slot and `allowAinsepEvalCommand` → `buildCommandTools({ allowCommand })`. commands/mcp.ts `permitted` honors allowCommand.
  - The browser-tab wiring is identical to main.
  - Ported in features/extensions: action-modes store (browser-tab forced off under eval; toggle throws) and disabledPlugins (`['browser-tab', ...(!ainsep ? ['ainsep'] : [])]`).
  - The workspace isolation check is ported.
- **Stickies (3450f804, 992b7755, dba5a82c, 8b1f14fb)**
  - features/notes-office/src/core/stickies.ts matches main's stickies/service.ts line for line, with storage, transaction, createTask and moveToTrash injected. The bridges/notes-office.ts wiring passes all of these, including `tasks.create` with the `record` hook and `desktopAvailable: stickyDesktop`.
  - All 8 commands are ported. `stickies.unpin` is now invoked via `registry.invoke` (same effect as main's registerAction return).
  - Ported elsewhere:
    - Trash: Sticky kind plus unpin on remove.
    - note.remove: sticky approval preview.
    - note.get / note_search: `sticky: true` flag.
    - migrateStickies.
    - library_search / library_get: `NOTE:` references gated by canReadStickies.
  - Sticky windows:
    - main/stickies/windows.ts: only change is report injected through diagnostics.
    - main/index.ts: refresh on NOTES_CHANNELS.changed; windows closed before services.
    - preload sticky-window.cts: unchanged.
    - build-preload.ts: identical.
    - renderer main.tsx: StickyWindowRoute.
  - Draft controls are published:
    - page-publication `stickyDraftControl` / `workspaceControlsFor`, injected through `ui.draftControl`.
    - `.difm-stickies` selector present.
  - Both CSS fixes and the Spanish dictionary are present.
  - The Tasks page Stickies tab is ported.
- **Design samples (caf75d31, 2f13bb47)**
  - Assets moved to features/views-design/src/adapters/design/samples/. `development/scripts/copy-feature-assets.mjs` (run by build:workspaces, which prebuild:main runs) copies non-TS files into features/*/dist, replacing the deleted bundle-design-samples.ts.
  - electron-builder only excludes `src` for @difm/views-design, so dist assets ship.
  - Palette hex values moved from style.css into per-direction tokens in samples.ts. The rendered CSS is equivalent.
  - Store `create` with screens/marks inside a SAVEPOINT is ported. `sampleCopyTitle` ("Samples 2") is ported.
  - The `board-add-samples` → `design.board.addSamples` mapping, guidance and DesignPage `ui.addSamples` are present. The renderer-effects-baseline entry was removed because the page moved into the feature.
- **Evals**
  - Fixture server moved from evals/fixtures/ainsep-sites to evals/lib/ainsep-sites. Imports were updated; the only stale reference is in development/codex-jobs/ainsep-evals.md (documentation).
  - The upstream companion modules are now loaded through realpath-checked `upstreamFile`. `build.repo` is already realpath'd.
- **Rationale restores (07a2db20, 78ebf5c2)**
  - Comments and report only.
  - Not a finding (style): evals/run.mjs:8 still says "Browser cases use only a disposable DIFM companion tab". The new header at evals/run.mjs:3 marks it as describing the former companion, so it is self-acknowledged.

### FFmpeg removal (acd9c778, 04f7e40f)
- Only the Jini `ffmpeg-transcode` agent plugin was retired:
  - catalog entry removed;
  - registry list/get filter `id <> 'ffmpeg-transcode'`;
  - search-index skips it;
  - package-install refuses it;
  - electron-builder.yml:29 excludes `@jini-ai/agent-plugins/{ffmpeg-transcode,dist/ffmpeg-transcode}`.
- No DIFM code imports the transcode adapter, and @jini-ai/agent-plugins dist/index.js does not reference it, so the exclusion cannot break module resolution.
- features/library-media/src/adapters/ffmpeg.ts (the local ffmpeg/ffprobe video poster) is unchanged and already optional (`.catch(optionalMediaFailure)`). No media path newly requires FFmpeg.

## Unverified suspicions
1. (low) A legacy `ffmpeg-transcode` row stays in `plugin_installs`, as the 78ebf5c2 report confirms. Two direct-SQL paths still see it:
   - features/admin/src/adapters/backups/snapshot.ts:88 snapshots and rewrites it;
   - features/extensions/src/adapters/plugins/packages.ts:165-167 (trash registerTable) could list it in Trash if it was trashed before the upgrade.

   It is likely harmless because registry.get/list hide it, but restoring it from Trash or a backup would revive an invisible row. I did not trace this end to end.
2. (low) evals/lib/ainsep-approval.mjs `ignoreDetachedApprovalFrame` now rethrows non-detach errors from `frameElement()` and `evaluate()`; before, it swallowed everything. A cross-origin or sandboxed fixture iframe that throws a different message could now abort approval handling in browser evals. Eval-only; not reproduced.
