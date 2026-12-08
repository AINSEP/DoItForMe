# Group b tool coverage — December 8, 2026

Branch `codex/rf-cov-b` started at `1819cb6b12562108dfaf23849065c5d018b97be0`. The trusted guard base was `910aa887ae81cd8b714d7655a9b59b2159320f5e`.

## Coverage

Nine flows in `tool-coverage/behavior-b.test.mjs` use the real registry behind MCP, with isolated app and synthetic engine profiles. For commands needing approval, the checks inspect the app's pending approval card and answer it via the owner-side bridge. The checks verify returned data, saved records, rendered routes and unchanged decoys. No command under test is mocked.

- **Action modes (3)** — `action.reviewBrowser`, `action.route`, `action.settings`.
- **Action Items (6)** — `actionItems.decide`, `actionItems.inspect`, `actionItems.list`, `actionItems.propose`, `actionItems.readSource`, `actionItems.weeklyTasks`.
- **Schedules (13)** — `schedule.background`, `schedule.context`, `schedule.create`, `schedule.delete`, `schedule.history`, `schedule.list`, `schedule.openRun`, `schedule.overview`, `schedule.pin`, `schedule.propose`, `schedule.run`, `schedule.setPaused`, `schedule.update`.
- **Tasks and task runs (23)** — `task.answers`, `task.approveDraft`, `task.confirmStatus`, `task.confirmTracker`, `task.context`, `task.create`, `task.delete`, `task.editDraft`, `task.get`, `task.list`, `task.log`, `task.open`, `task.previewTracker`, `task.references`, `task.run`, `task.saveDraft`, `task.saveReference`, `task.setStep`, `task.siteNotes`, `task.types`, `task.update`, `taskRun.refresh`, `taskRun.review`.
- **Watches (6)** — `watch.create`, `watch.delete`, `watch.list`, `watch.pause`, `watch.run_now`, `watch.update`.

Boundary cases are explicit. Browser approval refuses an unshared origin without opening a card. Native background settings return the desktop-required refusal in browser mode. The public-feed reader refuses non-public fixture URLs, so the watch checks verify the exact saved watch, its failed manual run receipt and no neighbor run. They do not claim live-feed success or notification delivery.

## Fixes found by the checks

- `features/tasks/src/tools/action-sources.ts:20` — Trying to read an unselected source produced an incident ID instead of telling the assistant to ask the owner to share it. The shared read/propose gate now returns a cataloged source-required refusal. The same check proves that the selected note still reads and that the unselected note never enters the queue.
- `features/tasks/src/tools/schedule-settings.ts:18` — The browser host reported missing native background support as an incident. The command now returns a desktop-required refusal without changing preferences or prompting for approval. The unsupported start-at-login condition also has its own refusal in the same command.
- The refusal copy and remediation are bound in `apps/desktop/src/main/composition/diagnostics/catalog.ts:43`.

## Removed duplicate tools

- `actionItems.review` duplicated `actionItems.decide` with different approval wording. `actionItems.decide` retains the renderer route and now has one clear creation/dismissal approval. The historic `review_action_item` spelling still resolves to the canonical command.
- `schedule.pause` duplicated `schedule.setPaused` with `paused: true`. `schedule.setPaused` is the single registered command for both pause and resume. The historic `schedule_pause` spelling still pauses without requiring the old caller to add an argument.

Both removed IDs were dropped from the registry and corresponding parity entries. No remaining Group b exceptions.

## Verification

| Live tool coverage | Catalog | Executable | Covered | Unavailable | Total exceptions | Group b exceptions | Failures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before, at `1819cb6b` | 577 | 427 | 18 | 150 | 409 | 53 | 0 |
| After | 575 | 425 | 69 | 150 | 356 | 0 | 0 |

- `pnpm run tool-coverage` with `DIFM_GUARD_BASE=910aa887` passed before and after. Afterward, all nine Group b flows, five original behavior tests and four gate tests passed. The single pre-existing Chrome shared-tab snapshot demo claim gap is unchanged.
- `DIFM_GUARD_BASE=910aa887 pnpm run gates` passed. It reported 356 vs. 409 static exceptions, zero parity classification errors and 291 existing guard findings, with no growth against the trusted base.
- `pnpm run guards:fixtures` passed. No demo-script cases, evals, journeys or headed sessions ran. No owner profile, signed-in engine or external service was used. No Jini edits, new allowances or baseline changes.
