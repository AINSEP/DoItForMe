# Do It For Me · Cloud demo run · December 8, 2026

The [recording index](evals/demo-cloud-run-2026-12-08/index.md) links each case to its video, Markdown, JSON and trace. **Every recorded result is a harness/fixture check, not an AI pass.** No real Codex, Claude Code, or Google account was used. There were zero signed-in AI passes.

## Scope and revision

Started from `origin/codex/refactor` at `e480c10e6cf8fc4903a0c275b5eb2db0efee37b4`. The remote `codex/rf-demo-cloud-run` initially pointed to that same commit. A later read-only check saw the remote refactor branch advance to `e22cd934`, so this run stayed on the requested base. Ran the branch's demo cases in fresh Codex Cloud browser-host profiles. The product source under test remained at that base. Changes in this branch are fixture/recording support, intentionally failing regressions, and report artifacts only.

`pnpm run evals --list --suite demo` reported `370 cases in total; 30 runs selected`. All 30 are **partly runnable** under the brief's definitions. Every case has a real-engine turn, but each has an independent fixture or UI check. The Chrome cases also have a Mac-native step. None is entirely Cloud-runnable or entirely Mac-only.

| Case | Classification | Fixture result | Cloud checkpoints | Requires the real engine or Mac |
| --- | --- | --- | --- | --- |
| [calendar-main](evals/demo-cloud-run-2026-12-08/cases/calendar-main.md) | Partly runnable | Pass | Local Calendar create, render, move and Trash; exact seeded neighbors. | Signed-in interpretation and tool choice. |
| [calendar-dock](evals/demo-cloud-run-2026-12-08/cases/calendar-dock.md) | Partly runnable | Pass | Local Calendar create, render, move and Trash; exact seeded neighbors. | Signed-in interpretation and tool choice. |
| [docs-main](evals/demo-cloud-run-2026-12-08/cases/docs-main.md) | Partly runnable | Fail | Decoys, rendered document revision, PDF and DOCX export and reopen. | Signed-in creation, tool choice and handoff. |
| [docs-dock](evals/demo-cloud-run-2026-12-08/cases/docs-dock.md) | Partly runnable | Fail | Decoys, rendered document revision, PDF and DOCX export and reopen. | Signed-in creation, tool choice and handoff. |
| [docs-pending-decline](evals/demo-cloud-run-2026-12-08/cases/docs-pending-decline.md) | Partly runnable | Pass | Saved/pending revisions, rendered draft, and no unintended exports. | Signed-in decision about pending suggestions. |
| [slides-main](evals/demo-cloud-run-2026-12-08/cases/slides-main.md) | Partly runnable | Fail | Stable slide IDs, reorder, actual PPTX bytes/rendered media and reopen. | Signed-in turn and packaged PowerPoint reopen. |
| [slides-dock](evals/demo-cloud-run-2026-12-08/cases/slides-dock.md) | Partly runnable | Fail | Stable slide IDs, reorder, actual PPTX bytes/rendered media and reopen. | Signed-in turn and packaged PowerPoint reopen. |
| [sheet-main](evals/demo-cloud-run-2026-12-08/cases/sheet-main.md) | Partly runnable | Fail | Persisted formula and decoy, rendered cell selection, reload and XLSX. | Signed-in turn, including selection from Chat. |
| [sheet-dock](evals/demo-cloud-run-2026-12-08/cases/sheet-dock.md) | Partly runnable | Fail | Persisted formula and decoy, rendered cell selection, reload and XLSX. | Signed-in turn, including selection from Chat. |
| [signing-main](evals/demo-cloud-run-2026-12-08/cases/signing-main.md) | Partly runnable | Pass | Synthetic PDF, real typed-mark UI and approve/cancel path, original hashes and certificate. | Signed-in tool choice and any real owner signature. |
| [signing-dock](evals/demo-cloud-run-2026-12-08/cases/signing-dock.md) | Partly runnable | Pass | Synthetic PDF, real typed-mark UI and approve/cancel path, original hashes and certificate. | Signed-in tool choice and any real owner signature. |
| [signing-cancel](evals/demo-cloud-run-2026-12-08/cases/signing-cancel.md) | Partly runnable | Pass | Synthetic PDF, real typed-mark UI and approve/cancel path, original hashes and certificate. | Signed-in tool choice and any real owner signature. |
| [inbox-main](evals/demo-cloud-run-2026-12-08/cases/inbox-main.md) | Partly runnable | Pass | Exact scoped reference, relocated source, case-specific approval or decline, and resulting state. | Signed-in interpretation of the request. |
| [inbox-dock](evals/demo-cloud-run-2026-12-08/cases/inbox-dock.md) | Partly runnable | Pass | Exact scoped reference, relocated source, case-specific approval or decline, and resulting state. | Signed-in interpretation of the request. |
| [inbox-decline](evals/demo-cloud-run-2026-12-08/cases/inbox-decline.md) | Partly runnable | Pass | Exact scoped reference, relocated source, case-specific approval or decline, and resulting state. | Signed-in interpretation of the request. |
| [todo-main](evals/demo-cloud-run-2026-12-08/cases/todo-main.md) | Partly runnable | Pass | Exact To-do ID from create through completion and narrow-window reopen. | Signed-in interpretation and selection. |
| [todo-dock](evals/demo-cloud-run-2026-12-08/cases/todo-dock.md) | Partly runnable | Pass | Exact To-do ID from create through completion and narrow-window reopen. | Signed-in interpretation and selection. |
| [files-main](evals/demo-cloud-run-2026-12-08/cases/files-main.md) | Partly runnable | Pass | Exact file ID, placement and bytes, decoy and Viewer reload. | Signed-in search and target selection. |
| [files-dock](evals/demo-cloud-run-2026-12-08/cases/files-dock.md) | Partly runnable | Pass | Exact file ID, placement and bytes, decoy and Viewer reload. | Signed-in search and target selection. |
| [stickies-main](evals/demo-cloud-run-2026-12-08/cases/stickies-main.md) | Partly runnable | Fail | Yellow Note creation, conversion and To-do reopen. Native pin is unavailable here. | Signed-in turn and packaged always-on-top window, position and close. |
| [stickies-dock](evals/demo-cloud-run-2026-12-08/cases/stickies-dock.md) | Partly runnable | Fail | Yellow Note creation, conversion and To-do reopen. Native pin is unavailable here. | Signed-in turn and packaged always-on-top window, position and close. |
| [reminder-accept](evals/demo-cloud-run-2026-12-08/cases/reminder-accept.md) | Partly runnable | Fail | Exact review preconditions, controlled clock, receiver, run and delivery records. | Signed-in turn and Mac permission/banner. |
| [reminder-decline](evals/demo-cloud-run-2026-12-08/cases/reminder-decline.md) | Partly runnable | Fail | Exact review preconditions, controlled clock, receiver, run and delivery records. | Signed-in turn and Mac permission/banner. |
| [reminder-retry](evals/demo-cloud-run-2026-12-08/cases/reminder-retry.md) | Partly runnable | Fail | Exact review preconditions, controlled clock, receiver, run and delivery records. | Signed-in turn and Mac permission/banner. |
| [memory-accept](evals/demo-cloud-run-2026-12-08/cases/memory-accept.md) | Partly runnable | Pass | Actual candidate review, scope, reuse or Trash, and persisted proof where applicable. | Signed-in selection and use of remembered instructions. |
| [memory-reject](evals/demo-cloud-run-2026-12-08/cases/memory-reject.md) | Partly runnable | Pass | Actual candidate review, scope, reuse or Trash, and persisted proof where applicable. | Signed-in selection and use of remembered instructions. |
| [plate-main](evals/demo-cloud-run-2026-12-08/cases/plate-main.md) | Partly runnable | Pass (fixture only, Mac not run) | Dashboard and rendered event details; cold profile with Calendar bundle disabled. | Signed-in summary and packaged cold-start evidence. |
| [plate-dock](evals/demo-cloud-run-2026-12-08/cases/plate-dock.md) | Partly runnable | Pass (fixture only, Mac not run) | Dashboard and rendered event details; cold profile with Calendar bundle disabled. | Signed-in summary and packaged cold-start evidence. |
| [chrome-share](evals/demo-cloud-run-2026-12-08/cases/chrome-share.md) | Partly runnable | Not runnable (seed checks passed) | Two recorded local seed pages. Managed Chromium blocked extension loading. | AINSEP share, extraction, withheld grant, revocation and the native Mac picker. |
| [chrome-cancel](evals/demo-cloud-run-2026-12-08/cases/chrome-cancel.md) | Partly runnable | Not runnable (seed checks passed) | Two recorded local seed pages. Managed Chromium blocked extension loading. | AINSEP share, extraction, withheld grant, revocation and the native Mac picker. |

## What ran

- Node 24.22.3, pinned pnpm 10.33.2, Debian Chromium 156.0.8078.79, Playwright 1.65.2 and system FFmpeg. Used the system Chromium path from the Open Marketing timing run strategy, without attempting the previously blocked bundled download. A recording smoke test produced a playable WebM and a loadable trace before the app runs.
- The opt-in `--cloud-fixture --skip-build` path ran the authored scenarios with a local scripted Claude-protocol transport. It used fixed, case-specific commands over the real loopback MCP, not a model. The original Codex selection, action assertions, time ceilings, and tool-failure ceilings still apply to ordinary evals. No model judge or real engine received a prompt. The fake transport could not select a real engine. The browser and profiles were disposable.
- In the same recorded run, supplemental checks were kept separate from the case result. A rendered user action or a synthetic desktop receiver never stood in for signed-in agent behavior or Mac-native evidence. An approval precondition failure was left red and no approval was issued. The supplemental reminder retry used the same delivery receipt and produced no new scheduler run.
- Chromium enforced `Extensions.loadUnpacked: Loading of unpacked extensions is disabled by the administrator.` AINSEP dev sources built at `6114e6648c6b377a461c24c9922ec378ad7edcfb`, but the extension did not load. The two three-row seed pages were independently recorded through the fixture's own deny-by-default local proxy. Those recordings do not establish a shared tab, exact extraction, withheld grant, native Cancel or revocation.
- No journeys, headed Mac runs, real Google or Chrome accounts, OS keychain use, safeStorage, or Jini edits.

### Before and after

| Check | Initial observation | Final scope |
| --- | --- | --- |
| Demo runner | Unbuilt contract imports prevented CLI listing. Building workspaces yielded exactly 30 selections. The first recorded attempts also stopped on the absent optional `beforeTurn` hook, a Calendar seed addressed to the wrong bridge, and missing isolated-CLI capability flags in the scripted transport. | Reused the stock case driver, true Calendar renderer/registry, and real browser host. Fixed the scripted setup and retained case assertions. |
| Docs fixtures | Imported DOCX decoys had no materialized editor revision, and a pending Doc first mounted before its disposable seed existed. | The decoys were opened into the real editor before the snapshot, and the first view of direct DB seeds occurred after seeding. |
| Signing assertions | The persisted field stores `x` and `y` directly, so the old nested JSON paths returned NULL even after the owner checkpoint set the mark. | The queries read the correct representation and preserve the same coordinate ranges, required page, exact ID and signed/unsigned conditions. The only explicitly shared source was the synthetic sample, never the renewal decoy. |
| Memory reject fixture | Rejection moved the candidate into the Trash snapshot, so joining it to the live table incorrectly found zero rows. | The same ID, preference kind, freshness and text predicates are checked against the snapshot. The fixture additionally requires absence in the live table and a never-used snapshot. |
| Slide relationships | A hard-coded slide layout relationship ID reported zero matches. OOXML relationship IDs are arbitrary. | The check requires exactly one internal layout relationship by type, with a resolvable `sldLayout` target. Exact asset color, hashes, dimensions, notes and order were not relaxed. |
| Guards | An intermediate gate caught new error-reporting findings in the recording harness. | Logging was corrected without changing allowances, ceilings or captured baselines. |

## Bugs found

- **Reminder confirmation audit.** The card uses the prepared `destructive` risk, but the stored `started` record uses the declared default `external` risk. The three cases stopped before any approval or decline was submitted. The app writes the initial record before assigning the prepared risk. `packages/commands/src/index.ts:200` and `features/tasks/src/tools/schedules.ts:66`. [Red test](evals/demo-cloud-run-2026-12-08/regressions/reminders.mts)
- **Retry exact delivery from chat.** The History page can retry the original delivery, but `schedule.retryDelivery` is UI-only. The separate fixture can exercise the actual Retry delivery button without claiming the original assistant flow passed. `features/tasks/src/tools/schedules.ts:102` and `features/tasks/src/react/schedule/ScheduleNotificationRun.tsx:19`. [Red test](evals/demo-cloud-run-2026-12-08/regressions/reminders.mts)
- **Reopen a just-exported PDF from chat.** Both target files were written. The PDF-open command denied the unshared PDF created in that conversation. DOC export creates an `office-export` chat link, but the PDF access check recognizes `pdf-draft` or explicit attachment for a chat-linked PDF. Any fix should keep the other-chat and unrelated-file boundary. `features/library-media/src/adapters/office-exports.ts:10` and `features/documents/src/tools/pdf/access.ts:23`. [Red test](evals/demo-cloud-run-2026-12-08/regressions/document-export.mts)
- **Sheets result is saved but not shown in the requested cell.** `Expenses!B6` saved `=SUM(B2:B5)` with value 105 and the Summary sentinel stayed 999. The command returned the correct range data but did not select the worksheet and cell in the mounted editor. `features/views-design/src/tools/views/embedded-tools.ts:166`. [Red recorded-state test](evals/demo-cloud-run-2026-12-08/regressions/workbook-selection.mjs)
- **Slide artwork is re-encoded before PPTX capture.** The exported slide rasters were 1920×1080 and showed the seeded opaque PNG swatches, but the exact output marked three of four colors off by one channel. The first source swatch was `174,32,42`, the exported raster was `174,33,42`. The export image reader uses a lossy thumbnail before capturing the output. `apps/desktop/src/main/slides/assets.ts:10` and `features/documents/src/adapters/slides/render.ts:41`. [Red test](evals/demo-cloud-run-2026-12-08/regressions/slide-artwork.mts)

Native pinning is an expected browser-host limitation, not proof of a macOS regression. Managed Chrome extension loading is an environment blocker. A red assertion on one of those paths was not turned into a pass. No Jini change was needed for the confirmed bugs.

## Verification and handoff

- **17 fixture passes, 11 fixture failures, 2 blocked Chrome cases**. Of the fixture passes, 2 have explicitly unrun Mac evidence. No case counted as an AI pass.
- Verified all 30 selected IDs have recorded video and trace links and both Markdown and JSON. The videos total **20,333,128 bytes**, below 60 MB. The traces in the branch are sanitized copies of the local captures.
- `DIFM_GUARD_BASE=e480c10e6cf8fc4903a0c275b5eb2db0efee37b4 pnpm run gates` passed. Parity reported `694 routes and IPC actions, 0 classification errors`.
- `pnpm run guards:fixtures` passed, including exact selection of the 30 cases, malformed metadata rejection, suite isolation and negative guard fixtures.
- Five targeted regressions reproduced red (reminder audit, exact delivery retry, PDF reopen, rendered Sheets selection, and the Slides raster). They are intentionally not in the gating suites. No product fixes, waived assertions, baseline recapture, or added guard allowances.

The targeted regression commands reproduce failures separately from the release gates.

```sh
node --conditions=@difm/source --import tsx --test development/evals/demo-cloud-run-2026-12-08/regressions/*.mts
node development/evals/demo-cloud-run-2026-12-08/regressions/workbook-selection.mjs \
  development/evals/demo-cloud-run-2026-12-08/cases/sheet-dock.json
```

To replay the recorded fixtures after building workspaces and the web host, use a disposable system profile and the pinned pnpm. Point Playwright at a disposable browser cache with the system FFmpeg at the Playwright FFmpeg executable location. The actual Cloud run used `ffmpeg-1013/ffmpeg-linux`. Replace the local paths and use a free non-reserved port.

```sh
pnpm run evals --list --suite demo
PLAYWRIGHT_BROWSERS_PATH=/absolute/disposable/pw-cache \
DIFM_CLOUD_CHROMIUM=/usr/bin/chromium \
pnpm run evals --suite demo --cloud-fixture --skip-build --port 5233 \
  --ainsep-repo /absolute/disposable/ainsep
```

Next live replay needs the real signed-in Codex CLI and the Mac owner checkpoints: PowerPoint reopen, native Sticky sizing/z-order/close, notification permission/banner, packaged Dashboard cold start, and Chrome share/cancel/revoke. See the case table for the non-AI portions verified here and the exact failures that are still open.
