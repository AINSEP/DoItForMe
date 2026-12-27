# Feature boundaries and error handling

- Branch **refactor/structure-errors-1223**
- Implementation head **888e19340c6a44bb439a8e551ccaf2bf6094b6e2**. The commit that adds this report follows the implementation head.
- Base **c6f476a0a6f2cc63a0ac14b60619538a1cb4824b**, the remote head of PR #319 while it was open. Merged main at **2f0d0d3c**, then again at **1bea7d5f** after #319 landed. Both integrations were ordinary merges.
- Draft against main, [PR #325](https://github.com/AINSEP/DoItForMe/pull/325). Each implemented part was committed and pushed separately. Parts 2 and 10 have follow-up guard commits.

## Parts

| Part | Result |
| --- | --- |
| 1. Error traversal | **5647a71e** collects AST children and requires every child to be a valid copy source. Bare error-message access was already caught. Fixtures cover stringifying a caught error and nesting hardcoded words inside a call. Fixed the in-scope findings, retired two unused-catch rows, and froze 28 newly detected rows in excluded areas. |
| 2. Error helpers | **25966425**, **6e7a1ed7** use the existing shared formatter directly in Trash, Skill Import, notification UI, and the in-scope view and canvas callers. Guard trust now follows resolved imports and established catalog declarations. Fixtures cover aliases, shadowing, and look-alike names and modules. The wrapper in features/views-design/src/core/errors.ts still serves the excluded office, document and sheet callers. Removing it requires editing those callers. |
| 3. Error debt | Already done in the requested six features. They started and ended with zero rows in development/quality/error-baseline.json, the file that stores the error debt. The general guard baseline contains no error rows. No change was needed for Part 3. |
| 4. Skill file access | **0635e010** keeps command registration in tools and wires the Node implementation through a skill-access port. The existing file policy supplies path checks, file identity and revision checks. The moved code preserves the placement and order of permission, executable, directory, link, file-size, UTF-8, temporary-file and recheck operations. |
| 5. Feature SQL | **7cfb5f43** moves Trash SQL into notes, tasks and views adapters and delivery SQL into tasks and messaging-notify adapters. Notes uses a new adapter file. The bridge coordinates registration, recovery, delivery and retries in the existing order. The SQL prepare-call ratchet excludes migrations and tests. |
| 6. Adapter value imports | **57494808** moves pure rules and copy into core and uses ports for task reads, file content reads and task revision digests. Type imports remain available. The guard freezes four excluded PDF imports and two imports in features/extensions/src/tools/skills/imports.ts, the excluded skill-status flow. |
| 7. Public entries | **d24c52aa** replaces wildcard entries with named exports. Immediately before this part, the entry points exposed 163 extension adapter, 59 extension React and 78 chat adapter names. They now expose 73, 40 and 53. The reference scan found two retired names with no remaining TypeScript users, **AutoPluginMatch** and **DownloadedRuntime**. Their declarations remain in the source. |
| 8. Time and IDs | **3253fafc** injects clocks into dashboard summaries, relative task queries, activity and phone reviews, and injects IDs into login approvals and view placements. The core search covered empty Date construction, Date.now, clock defaults, randomUUID and other random-ID spellings. Other matched core code already took its clock or ID generator, or constructed dates from an explicit value. The excluded admin dashboard bridge still uses the clock-independent task filter. The new test verifies the same fixed instant in UTC and Los Angeles. |
| 9. Hooks | **802447b5** supplies custom hooks through the sidebar and canvas composition and removes all 23 hook rows for the requested components. The two canvases retain exact-content freeze checks, pinned to their updated source. The JSX layout and action wiring were preserved. |
| 10. Guard gaps | **33f726a3**, **fb768f51**, **888e1934** add saved-chart storage to the existing Jini queue and reject app-source imports anywhere under plugins/. The fixture checks that changing a grandfathered type import into a runtime import is rejected. The five calendar type imports retain exact allowances. The saved-chart store has a zero-line growth limit in the existing queue format, including on the branch adding it. The fixture confirms a one-line increase fails. |

No product decision, schema change or change to a published @jini-ai package was needed for the implemented changes.

## Baseline counts

| Measure | Before | After |
| --- | ---: | ---: |
| General guard baseline rows | 158 | 135 |
| Hook-injection rows, all components | 44 | 21 |
| Hook-injection rows, three requested components | 23 | 0 |
| Error copy rows | 31 | 59 |
| Unused-catch rows | 113 | 111 |
| Vague-copy rows | 9 | 9 |
| Total error rows | 153 | 179 |
| Storage baseline rows | 104 | 101 |
| App-main prepare calls, outside migrations and tests | 69 | 54 |
| Tool value imports from adapters | 32 | 6 |
| Plugin imports from desktop app source | 5 | 5 |

The three retired storage rows arrived through the main merge. The new structure snapshot contains 31 rows. Twenty per-file rows count the 54 prepare calls, six rows track tool imports and five track calendar imports.

### Part 1 excluded findings

The following are the 28 added error rows. Line numbers reflect the final integrated sources.

| File | Lines |
| --- | --- |
| apps/desktop/src/renderer/composition/office-drop.ts | 55 |
| apps/desktop/src/renderer/live-document.ts | 77 |
| apps/desktop/src/web-host/built-renderer.ts | 22 |
| features/documents/src/react/pdf/PdfFile.tsx | 24, 67 |
| features/documents/src/react/pdf/PdfSigningWorkspace.tsx | 467 |
| features/documents/src/react/pdf/PdfViewer.tsx | 85 |
| features/documents/src/react/pdf/signing-state.ts | 25, 44 |
| features/documents/src/react/pdf/view-state.ts | 18, 25, 29 |
| features/documents/src/react/slides/AssetPicker.tsx | 22 |
| features/documents/src/react/slides/DeckEditor.tsx | 33 |
| features/documents/src/react/slides/DeckEmbed.tsx | 32 |
| features/documents/src/react/slides/DeckTitleDialog.tsx | 44 |
| features/documents/src/react/slides/HtmlDeckTools.tsx | 72 |
| features/documents/src/react/slides/HtmlSlide.tsx | 49 |
| features/documents/src/react/slides/SlidePreview.tsx | 18 |
| features/documents/src/react/slides/live-decks.ts | 24 |
| features/documents/src/react/slides/presentation-import.ts | 22 |
| features/documents/src/react/slides/style-fields.tsx | 14 |
| features/notes-office/src/react/NoteEditor.tsx | 41 |
| features/notes-office/src/react/TaskArtifactDraft.tsx | 19 |
| packages/pdf/src/adapters/raster.ts | 40 |
| plugins/agent/gmail/server.mjs | 102 |
| plugins/agent/meetings/src/react/recording-controls.tsx | 67 |
| plugins/agent/meetings/src/react/review-draft.ts | 23 |

### Part 6 and Part 10 retained imports

The tools snapshot retains the PDF imports from signing-batch-commands.ts, signing-commands.ts, signing-questions.ts and view-commands.ts under features/documents/src/tools/pdf. It also retains skills/package.ts and skills/service.ts imports from features/extensions/src/tools/skills/imports.ts.

The five calendar imports from the desktop calendar-ui.ts module are in calendar-page.tsx, editor.tsx, grid.tsx, side-panel.tsx and state.ts under plugins/agent/difm-calendar/src/react.

## Verification

| Command or focused run | Result |
| --- | --- |
| pnpm install --frozen-lockfile with pnpm 10.33.2 | Passed with the registry proxy after the initial Corepack download hit a DNS error. Repeated after the first main merge. |
| pnpm run check:quick | Jini-first and Oxlint passed. The stock tsrs pass stopped on unavailable workspace declarations. The Oxlint and changed-source guard commands were also run independently before publication. |
| node scripts/tsrs.mjs with source-resolution configs | Passed for the desktop renderer, all ten changed feature projects, and the commands and contracts packages. Main and scripts each reported five diagnostics in the excluded features/documents/src/core/sheets-service.ts, where source resolution infers format as a string. |
| node development/scripts/check-guards.mjs --changed, node development/scripts/guard-negative-fixtures.mjs, direct error ratchet and git diff --check | Passed. The actual error scan matched the 179 checked-in rows after the final merge. |
| DIFM_GUARD_BASE=origin/main node development/scripts/check-guards.mjs | Exit 1 on the merged source. Reported 55 missing generated feature exports and 11 unresolved generated-artifact imports. The output reported no strict source findings. This run preceded the final top-level plugin inventory fixture, which passed the changed-source guards. |
| node --import tsx --conditions=@difm/source --test with the operation-error and extension product-name tests | 5 passed. |
| Same runner with notes-saved-data.test.ts and tasks-schedules.test.ts | 2 passed with the normal storage entry resolved. The first run failed to load storage because the temporary path map pointed to its declarations. |
| Same runner with the external MCP connection, secret cards, weekly action sources, goal engine, watch and query-binding tests | 46 passed. |
| Same runner with the date-query and query-binding tests and the desktop command-surface, undo-approval and delete-card tests | 48 passed across two invocations. The date-query test also passed at its final location under src/testing. |
| Renderer layout and notification runs with the renderer test loader | ui-leftovers.test.tsx passed all 5 cases with the repository JSX test settings. page-layout.test.ts could not load the editor’s generated CSS. Auto-review denied the attempted build command because it included the excluded editor package and its style-copy script. |

The full test suite, the built-web-host skill and schedule delivery coverage files, AI evals, scripted journeys, desktop packaging and real account runs were outside the completed checks. The focused results establish static boundaries, deterministic time-zone filtering, saved-notes compatibility and the exercised command and approval paths. An installed desktop run is needed to verify the actual sidebar and canvas appearance, full approval and filesystem behavior across platforms, and delivery to real notification channels.

## Second pass

Run where the full test suite works. origin/main was at **1bea7d5f** at the start and at the finish, and was already in the branch both times, so no merge commit was needed.

### Fixes

All six review items were checked against the code first.

| Item | Result |
| --- | --- |
| 1. Lost clean wording | True. **6c955243**: `operationError` removes an optional `[DIFM_INPUT]` and `Cannot run operation <id>.` before matching raw text. Other codes, and `[DIFM_INPUT]` without that phrase, are unchanged. The remaining `packageError` uses moved to `operationError` with the same fallback, and `packageError` is gone. |
| 2. Other replaced helpers | No other loss found. No commit. |
| 3. Approval catch | True. **5b07d419**, then **2ccb3d0e**: the catch reports through `reportRendererFailure`, which logs no error text, and shows the fixed sentence. The sentence has to be a named constant: the error guard rejects it written inline in a catch, and `check:quick` did not show that. |
| 4. `schedule-delivery:` | True. **a9b76f4f**: `scheduleDeliveryPrefix` lives in `@difm/contracts`. The recovery query now binds it as a parameter. |
| 5. Retired public names | Nothing to restore. No commit. |
| 6. Unread values | **7c6a2ddb**: the tasks `taskError` port, the history hook's `ui` argument, `messagingError` and one unused type import. |

### Helpers compared with origin/main

"Same" means the same fallback words. None of these helpers logged before, except those that were already `operationError`.

| Old helper | Result |
| --- | --- |
| `packageError` | Fallback same. The lost prefix strip is item 1. |
| `taskError` (tasks screens, task query), notification `errorText` | Same: it was already `operationError`. |
| `describeError` (views, canvas, sidebar), Trash `describeFailure`, skill import `errorText` | Same: each already called `operationError` or kept its own fixed words. |
| `notesError` (meeting review, chat reference picker) | Same: already `operationError`. |
| `failureMessage` (memory) | Same fallback and bridge prefix strip. Raw system text is now hidden. |
| `libraryError` call sites | Same fallback and prefix strip. Raw system text is now hidden. |
| `messagingError` | Same fallback. The old one removed everything up to the first `Error: `, the new one removes only the bridge prefix. |
| chat `describeFailure` (skill mark) | Same fallback. The bridge prefix and raw text are now hidden. |
| secret key `failureCopy` | Same: inlined call to the same helper. Cancellation still shows nothing. |
| `groupError` (skill groups) | Same words, same silent cancellation. |
| extension tool `describeFailure` | Moved to core unchanged, cause kept. |

For the newly shared cases, an empty error message now shows the fallback where some old helpers showed nothing.

### Commands

| Command | Exit | Count |
| --- | ---: | --- |
| `pnpm run gates` | 0 | after **2ccb3d0e** |
| `pnpm run guards` | 0 | after **2ccb3d0e** |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | |
| `pnpm test` | 0 | 1,508 passed, 0 failed, 0 skipped |
| `pnpm run tool-coverage` | 0 | 21 files, 177 passed, 0 failed; 527 of 527 executable tools covered |

The first `gates` and `guards` runs exited 1 on the line fixed by **2ccb3d0e**, a failure this pass introduced. `pnpm test` and `tool-coverage` ran just before that commit; only the approval card's unit test was run again after it, and passed. No suite was run on origin/main, because none failed for a reason that needed comparing.

### Browser check

The built web host of the branch and of origin/main, side by side with throwaway data and the synthetic engine: sidebar, saved view, canvas editor, Trash (a note, a to-do and a view deleted, listed and restored), Notes and Tasks afterwards, and the skills page. Page text and controls matched apart from a clock time and random error IDs. No console errors.

**Fault on origin/main as well as this branch, not fixed here:** every plugin and agent plugin details screen shows "This page stopped rendering" (51 of each). The first underlying error is `hooks.useConfirmController is not a function`, and after supplying it, `hooks.useNativeDialog is not a function`. `apps/desktop/src/renderer/composition/admin-presentation.tsx` passes the Jini admin kit only two hooks and casts the object to the whole kit type, which hides the gap from type checking. Commit `abf8a047` fixed a similar details failure at an earlier Jini upgrade. That the latest upgrade caused this one is a likely reading, not verified.

To compare the package screens anyway, both builds were temporarily given the kit's test stand-ins for the missing hooks (not committed). All 102 screens then rendered with identical text on both. This does not show how those screens behave with real hooks, or what they show when an operation is refused.

### Not run

AI evals, scripted journeys, the Coverage and packaging workflows, desktop packaging, real engine sign-ins and real notification channels. The five-whys entry for the details crash was not filed in the private tracker, which is not reachable from this environment.
