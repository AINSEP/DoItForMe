# Coverage and behavior tests, 2026-12-19

Branch base `d0eab15c7988870ed014e3f35ea1897224dc5ed9` was `origin/main` at branch creation. PR #142 was open at the base check. Both measurements use `pnpm coverage` in Codex Cloud with Node 24.22.3, pnpm 10.33.2 and c8 12.0.0. Browser fixtures that support the system Chromium override used `/usr/bin/chromium`.

## Test counts

| Run | Tests | Passed | Failed | TODO | Skipped | Cancelled |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Before | 818 | 754 | 62 | 2 | 0 | 0 |
| After | 824 | 814 | 8 | 2 | 0 | 0 |

The coverage runner counts Node-defined tests, including nested tests. Both runs passed all 285 desktop tests and all 139 tests in the native PDF and workbook group. The after run passed all six new tests and 117 of 124 tool fixture and gate tests.

Both coverage commands wrote their reports and exited with status 1. The baseline had 60 tool fixture failures from browser-host setup, one synthetic Codex host startup timeout and one missing bundled Chromium error in the watch-window test. A separate synthetic host reached command readiness after about 65 seconds against the fixtures’ 45-second startup window. The baseline shared the Cloud machine with the isolated gate build. On the after run, the Codex fixture passed. Seven tool cases failed during host startup in the ranking and general behavior suites. Both of those suites passed at baseline. The watch-window test still required bundled Chromium. Its targeted recheck passed both cases using the supported option `DIFM_CLOUD_CHROMIUM=/usr/bin/chromium node --test evals/lib/watch-window.test.mjs`. Both measurements retained the existing OM28 and OM29 TODOs.

Full `pnpm run gates`, `pnpm run check:quick` and `git diff --check` passed on the test changes.

## Line and branch coverage by area

Each rate is the sum of covered lines or branches divided by the corresponding total in that path. The full desktop workspace and its three requested source areas are shown separately. N/A denotes an area with no instrumentable source files in the report. The V8 branch denominator expands when a newly loaded module exposes branch ranges.

| Area | Lines before | Branches before | Lines after | Branches after |
| --- | ---: | ---: | ---: | ---: |
| `apps/desktop` | 37.31% | 66.06% | 37.31% | 66.06% |
| `apps/desktop/src/main` | 43.04% | 71.83% | 43.04% | 71.83% |
| `apps/desktop/src/preload` | 0.00% | 0.00% | 0.00% | 0.00% |
| `apps/desktop/src/renderer` | 23.19% | 39.71% | 23.19% | 39.71% |
| `features/admin` | 26.74% | 67.69% | 26.74% | 67.69% |
| `features/chat` | 30.02% | 67.29% | 30.02% | 67.29% |
| `features/documents` | 34.94% | 71.60% | 34.94% | 71.60% |
| `features/extensions` | 21.10% | 66.32% | 21.10% | 66.32% |
| `features/learning` | 0.00% | 0.00% | 0.00% | 0.00% |
| `features/library-media` | 25.85% | 73.91% | 25.85% | 73.91% |
| `features/messaging-notify` | 0.00% | 0.00% | 0.00% | 0.00% |
| `features/notes-office` | 1.41% | 10.00% | 1.41% | 10.00% |
| `features/secrets-vault` | 8.37% | 34.48% | 8.37% | 34.48% |
| `features/tasks` | 17.97% | 74.15% | 31.67% | 77.93% |
| `features/views-design` | 8.84% | 31.88% | 8.84% | 31.88% |
| `packages/commands` | 75.53% | 52.22% | 75.53% | 52.22% |
| `packages/contracts` | 88.43% | 76.69% | 88.43% | 76.69% |
| `packages/editor` | 0.00% | 0.00% | 0.00% | 0.00% |
| `packages/mcp-oauth` | 0.00% | 0.00% | 0.00% | 0.00% |
| `packages/memory` | 0.00% | 0.00% | 94.13% | 76.53% |
| `packages/notifications` | 0.00% | 0.00% | 0.00% | 0.00% |
| `packages/pdf` | 1.57% | 37.84% | 1.57% | 37.84% |
| `packages/scheduler` | 8.89% | 70.59% | 72.89% | 65.38% |
| `packages/sheets` | 0.00% | 0.00% | 0.00% | 0.00% |
| `packages/sortable-nav` | 0.00% | 0.00% | 0.00% | 0.00% |
| `packages/storage` | 68.00% | 84.21% | 68.00% | 84.21% |
| `plugins/agent/action-items` | N/A | N/A | N/A | N/A |
| `plugins/agent/ainsep` | 62.01% | 82.14% | 62.01% | 82.14% |
| `plugins/agent/antigravity` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/apply-to-jobs` | 48.70% | 56.67% | 48.70% | 56.67% |
| `plugins/agent/browser-speech` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/browser-tab` | 30.06% | 68.97% | 30.06% | 68.97% |
| `plugins/agent/codex` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/computer-and-browser` | N/A | N/A | N/A | N/A |
| `plugins/agent/computer-use` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/deepgram-transcription` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/difm-calendar` | 78.23% | 70.49% | 78.23% | 70.49% |
| `plugins/agent/difm-playbook` | N/A | N/A | N/A | N/A |
| `plugins/agent/discord` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/email` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/fast-api` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/gmail` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/google-calendar` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/hermes-skills` | N/A | N/A | N/A | N/A |
| `plugins/agent/higgsfield` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/home-assistant` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/image-gen` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/image-prompting` | N/A | N/A | N/A | N/A |
| `plugins/agent/meetings` | 33.43% | 64.29% | 33.43% | 64.29% |
| `plugins/agent/openai-voice` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/page-builder` | N/A | N/A | N/A | N/A |
| `plugins/agent/scan-templates` | N/A | N/A | N/A | N/A |
| `plugins/agent/security-guidance` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/signal` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/skill-sources` | N/A | N/A | N/A | N/A |
| `plugins/agent/slack` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/telegram` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/video-gen` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/weather` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/web-search` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/whatsapp` | 0.00% | 0.00% | 0.00% | 0.00% |
| `plugins/agent/workspace-starter` | 0.00% | 0.00% | 0.00% | 0.00% |

The scheduler gained covered branches from 24/34 to 102/156 while its reported percentage fell as the denominator expanded.

## Fifteen least-covered logic files

Each file below measured **0.00% lines and 0.00% branches** at baseline. For tied files I prioritized workspace logic, feature cores and main-process bridges, then used uncovered executable lines and path order. I omitted generated files, types, translation data, entry-point re-exports and the Jini swap paths. The behaviors below identify gaps in focused assertions. The runner can miss source execution when a test uses compiled workspace output or an isolated browser host.

1. [packages/scheduler/src/scheduler.ts:94](../packages/scheduler/src/scheduler.ts#L94)
   - Roll back the partial job write when committing its result fails, record a failed run and allow a later retry. [scheduler.ts:94](../packages/scheduler/src/scheduler.ts#L94)
2. [features/tasks/src/core/runner.ts:87](../features/tasks/src/core/runner.ts#L87)
   - Reject an expired or superseded review, then continue with the edited draft after a fresh approval. [runner.ts:87](../features/tasks/src/core/runner.ts#L87)
   - Recover an in-flight external read as unknown, fence late completion and reject the stale step after a restart. [runner.ts:141](../features/tasks/src/core/runner.ts#L141)
3. [features/messaging-notify/src/core/messaging/service.ts:47](../features/messaging-notify/src/core/messaging/service.ts#L47)
   - Reject concurrent configuration changes and keep the session paused during credential removal. [service.ts:47](../features/messaging-notify/src/core/messaging/service.ts#L47)
   - Stop applying and advancing polled messages after the account is disconnected or the channel is disabled. [service.ts:108](../features/messaging-notify/src/core/messaging/service.ts#L108)
   - Coalesce overlapping poll requests and recover the polling slot after a rejection. [service.ts:151](../features/messaging-notify/src/core/messaging/service.ts#L151)
4. [features/documents/src/core/deck-store.ts:54](../features/documents/src/core/deck-store.ts#L54)
   - Refuse to add or duplicate at the deck limit and preserve the only slide on a removal attempt. [deck-store.ts:54](../features/documents/src/core/deck-store.ts#L54)
   - Reject conflicting insertion positions and retain the deck order after rejection. [deck-store.ts:79](../features/documents/src/core/deck-store.ts#L79)
   - Keep at most twenty undo revisions and leave revisions unchanged for no-op edits. [deck-store.ts:139](../features/documents/src/core/deck-store.ts#L139)
5. [apps/desktop/src/main/composition/bridges/notification-outbox.ts:38](../apps/desktop/src/main/composition/bridges/notification-outbox.ts#L38)
   - Restart a dead worker with bounded backoff and reject its pending writes without replaying them. [notification-outbox.ts:38](../apps/desktop/src/main/composition/bridges/notification-outbox.ts#L38)
   - Release callers waiting for a worker and reject in-flight calls during shutdown. [notification-outbox.ts:105](../apps/desktop/src/main/composition/bridges/notification-outbox.ts#L105)
6. [apps/desktop/src/main/composition/bridges/plugin-messaging.ts:28](../apps/desktop/src/main/composition/bridges/plugin-messaging.ts#L28)
   - Abort the held receive lease when a different session takes over or polling stops. [plugin-messaging.ts:28](../apps/desktop/src/main/composition/bridges/plugin-messaging.ts#L28)
   - Refuse account labels containing the credential and surface a connection error. [plugin-messaging.ts:55](../apps/desktop/src/main/composition/bridges/plugin-messaging.ts#L55)
   - Treat malformed or failed delivery and attachment replies as uncertain and reject oversized audio results. [plugin-messaging.ts:81](../apps/desktop/src/main/composition/bridges/plugin-messaging.ts#L81)
7. [packages/editor/src/word-extensions.ts:49](../packages/editor/src/word-extensions.ts#L49)
   - Preserve page breaks, column counts and header/footer regions through an editor HTML round trip. [word-extensions.ts:49](../packages/editor/src/word-extensions.ts#L49)
   - Preserve the note text and metadata of footnotes, contents markers and inline comments through an editor HTML round trip. [word-extensions.ts:90](../packages/editor/src/word-extensions.ts#L90)
8. [features/notes-office/src/core/stickies.ts:47](../features/notes-office/src/core/stickies.ts#L47)
   - Reorder a sticky without losing other rows' pin and bounds data, and refuse positions beyond the board. [stickies.ts:47](../features/notes-office/src/core/stickies.ts#L47)
   - Roll back sticky conversion when the linked note update fails, and respect the note link limit. [stickies.ts:62](../features/notes-office/src/core/stickies.ts#L62)
   - Refuse desktop pinning in a browser-only session and ignore a late bounds update for a deleted sticky. [stickies.ts:98](../features/notes-office/src/core/stickies.ts#L98)
9. [apps/desktop/src/main/composition/bridges/vault-plugin-declarations.ts:38](../apps/desktop/src/main/composition/bridges/vault-plugin-declarations.ts#L38)
   - Use the credential card matching the server binding and avoid duplicate rows for cards already represented by a server. [vault-plugin-declarations.ts:38](../apps/desktop/src/main/composition/bridges/vault-plugin-declarations.ts#L38)
   - Keep available key declarations visible when one plugin's server lookup fails. [vault-plugin-declarations.ts:87](../apps/desktop/src/main/composition/bridges/vault-plugin-declarations.ts#L87)
10. [features/messaging-notify/src/core/messaging/event-messages.ts:13](../features/messaging-notify/src/core/messaging/event-messages.ts#L13)
    - Enforce pairing and receive budgets per minute and discard stale or future event timestamps. [event-messages.ts:13](../features/messaging-notify/src/core/messaging/event-messages.ts#L13)
    - Keep voice notes and approval replies in the paired chat even when ordinary text from the paired sender may arrive in another chat. [event-messages.ts:46](../features/messaging-notify/src/core/messaging/event-messages.ts#L46)
    - Release the claimed event when message processing fails so a later delivery can retry. [event-messages.ts:92](../features/messaging-notify/src/core/messaging/event-messages.ts#L92)
11. [apps/desktop/src/main/composition/bridges/library-vision.ts:20](../apps/desktop/src/main/composition/bridges/library-vision.ts#L20)
    - Reject malformed or oversized engine replies and return bounded normalized word positions from valid replies. [library-vision.ts:20](../apps/desktop/src/main/composition/bridges/library-vision.ts#L20)
    - Clean up staged OCR input after an engine failure or abort. [library-vision.ts:62](../apps/desktop/src/main/composition/bridges/library-vision.ts#L62)
12. [apps/desktop/src/main/composition/bridges/goals.ts:23](../apps/desktop/src/main/composition/bridges/goals.ts#L23)
    - Limit command checks to the goal's creating chat and hide UI-only, background and write commands from eligible checks. [goals.ts:23](../apps/desktop/src/main/composition/bridges/goals.ts#L23)
    - Emit a revision-keyed notification for a blocked goal and route it to the inbox. [goals.ts:40](../apps/desktop/src/main/composition/bridges/goals.ts#L40)
13. [packages/memory/src/memory.ts:19](../packages/memory/src/memory.ts#L19)
    - Preserve conversation scope through edits and restrict the AI's search and recall to the current chat and global memories. [memory.ts:19](../packages/memory/src/memory.ts#L19)
    - Release a run’s candidate capacity after rejection and keep pending candidates out of search. [memory.ts:52](../packages/memory/src/memory.ts#L52)
    - Expose only memories that fit the digest budget and record usage only for included entries. [memory.ts:24](../packages/memory/src/memory.ts#L24)
14. [apps/desktop/src/main/composition/bridges/admin-dashboard.ts:15](../apps/desktop/src/main/composition/bridges/admin-dashboard.ts#L15)
    - Count failed, limited and interrupted recent schedule runs, omit deleted schedules and retain the total when the display list is truncated. [admin-dashboard.ts:15](../apps/desktop/src/main/composition/bridges/admin-dashboard.ts#L15)
    - Exclude signed or deleted PDF drafts and expired phone reviews from actionable records. [admin-dashboard.ts:21](../apps/desktop/src/main/composition/bridges/admin-dashboard.ts#L21)
    - Combine the pending chat approval and enabled Action Items proposals while capping the visible entries independently of the total. [admin-dashboard.ts:60](../apps/desktop/src/main/composition/bridges/admin-dashboard.ts#L60)
15. [features/tasks/src/core/steps.ts:31](../features/tasks/src/core/steps.ts#L31)
    - Record a human handoff as ready while leaving the human step unexecuted. [steps.ts:34](../features/tasks/src/core/steps.ts#L34)
    - Require a draft of an allowed kind before completing an evidence-dependent step. [steps.ts:76](../features/tasks/src/core/steps.ts#L76)
    - Move a needs-input step back to review and redact notes and evidence recorded by the task runner. [steps.ts:54](../features/tasks/src/core/steps.ts#L54)

## Behavior tests added

- Task execution rejects expired and superseded approvals and preserves the pending draft. Refreshing the approval allows the owner's edit and resumes to human handoff. Recovery marks interrupted reads unknown, fences late receipt updates and prevents an old attempt from finishing the restarted step. [Task runner tests](../features/tasks/src/adapters/tasks/task-runner.test.ts)
- Search, recall and edits preserve conversation scope. Candidate pressure blocks the ninth pending item for a run, rejection releases capacity, and acceptance makes the candidate searchable. Recall respects the digest budget and marks only included memories as used. [Memory tests](../packages/memory/test/memory-scope.test.ts)
- A failing scheduler commit rolls back a real SQLite write and leaves a failed run in history. Retrying records one successful result. [Scheduler test](../packages/scheduler/test/commit.test.ts)

### Mutation check

In an isolated copy of the scheduler source, I changed the failed-commit outcome from `failed` to `succeeded`. The test failed at its run-history assertion with actual status `succeeded` and expected status `failed`. I restored the source byte-for-byte and reran the test successfully. [Mutation site](../packages/scheduler/src/scheduler.ts#L103)

## Jini swap paths skipped for new tests

- Audio in `features/chat/src/react/audio/**`, `apps/desktop/src/main/audio.ts`, `apps/desktop/src/renderer/audio/**`, `apps/desktop/src/renderer/composition/audio-provider.ts` and `apps/desktop/src/renderer/composition/chat-audio.tsx`
- `plugins/agent/{browser-speech,image-gen,higgsfield}/**`
- RPC entry files under `plugins/agent` for apply-to-jobs, discord, email, google-calendar, higgsfield, home-assistant, image-gen, openai-voice, security-guidance, signal, slack, telegram, video-gen, weather, web-search and whatsapp
- `packages/{sheets,pdf,storage,notifications}/**`
- `features/notes-office/src/adapters/word.ts`, `development/scripts/lib/guard-*` and `apps/desktop/src/renderer/components/FileDrop.tsx`
- `packages/sortable-nav/**`, `apps/desktop/src/main/commands/sidebar.ts`, `apps/desktop/src/renderer/components/AppSidebar.tsx`, `apps/desktop/src/renderer/components/sidebar-order.css`, `apps/desktop/src/renderer/hooks/use-interface-preferences.ts`, `packages/contracts/src/nav/sidebar-layout.ts` and `packages/contracts/src/sidebar.ts` [PR #102](https://github.com/AINSEP/DoItForMe/pull/102)
- `packages/mcp-oauth/src/adapters/sqlite.ts` [PR #140](https://github.com/AINSEP/DoItForMe/pull/140)
- Plugin archive and package readers in `features/extensions/src/adapters/plugins/{agent-packages,archive,regular-packages}.ts` [PR #138](https://github.com/AINSEP/DoItForMe/pull/138)
- Retiring trace writer files in `apps/desktop/src/main/composition/diagnostics/traces/{trace-db,trace-port,trace-rows,trace-schema,trace-store,trace-worker}.ts` [PR #143](https://github.com/AINSEP/DoItForMe/pull/143)
- Text helper swap sites in `apps/desktop/src/main/{composition/bridges/notification-native.ts,localized-dialog.ts}`, `apps/desktop/src/renderer/i18n/index.ts`, `features/chat/src/{adapters/phone-artifacts,react/chat-transport}.ts`, `features/tasks/src/core/action-evidence.ts`, `features/views-design/src/adapters/views/{embedded,embedded-exports}.ts`, `packages/contracts/src/slide-html.ts` and `packages/editor/src/toolbar.tsx` [PR #144](https://github.com/AINSEP/DoItForMe/pull/144)
- UI helper swap sites in `apps/desktop/src/renderer/components/{DownloadNotice,SectionTabs,SideTabs}.tsx`, `apps/desktop/src/renderer/hooks/use-app-version.ts` and `apps/desktop/src/renderer/shared/WorkspaceDialog.tsx` [PR #146](https://github.com/AINSEP/DoItForMe/pull/146)

`development/jini-queued.json` was absent at the base. The coverage runner retained its normal scope, including these paths.
