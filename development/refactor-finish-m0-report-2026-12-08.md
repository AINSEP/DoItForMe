# Wave 1A · M0 host seams · 2026-12-08

Started from `2e9acec51ec4806a6ed05202ca2ff159e3fa9f52` on `codex/refactor`. The landing base is `7b71a6c27ded559326e09ea268783d1496bb750e`, which adds only the demo audit document. Scope is the approved M0 host, transport-contract and callback seams. Files and Meeting callers only switch to injected capabilities at the moved wire boundary. Their feature policy and UI remain for Wave 1B.

## Verification

- `pnpm install --frozen-lockfile` used the pinned pnpm 10.33.2 with Node 24. The lockfile is unchanged.
- `pnpm run gates` passed with `DIFM_GUARD_BASE` pinned to the landing base SHA above. No emitted web host existed at the start. Gates built Electron, preload and renderer, then invoked `pnpm --filter difm-desktop run build:web` and emitted `apps/desktop/dist/web/web-host/index.js` before running the import guard. No separate web build prerequisite is needed.
- `pnpm run guards:fixtures` passed. The added loader fixture verifies actual catalog targets are resolved and that an unmodeled expression at the same site is still flagged.
- Vite chunk-size and Fontconfig cache warnings were nonblocking. The playbook static check passed for 538 fixture names.
- No test suites, evals, journeys, Vitest, Playwright, app launch, owner profile or port 5176.

| Guard allowances | Before | After |
| --- | ---: | ---: |
| General | 595 | 587 |
| R1d | 329 | 329 |
| Storage | 114 | 114 |
| Total | 1,038 | 1,030 |

Eight exact general rows were removed. Contract impurity went from 4 to 0. Unmodeled loaders went from 7 to 4 (dev package metadata, the upstream catalog, and the optional audio provider). The scheduler transport's stale-proposal lookup removed one complexity row (14 to 13). No new or raised allowance, recapture, or change to the adoption sizes. The two runtime and 48 type-cycle rows remain for their assigned waves. No frozen paths or parity ceilings changed.

## Wires, commands and demo-sensitive paths

- No parity or visibility delta. The inventories are unchanged. Gates found all 694 route and IPC keys, zero classification errors, 406 visible command/bridge IDs and 132 UI-only IDs. The shared composition manifest and binder count are unchanged.
- No native IPC or HTTP channel/envelope delta. Preload is byte-identical. The transport check still found 51 command aliases, 23 Library aliases on two wires, four lifecycle/continuation channels, three Notes mutation aliases, five Phone aliases, 10 preload event lifecycles and 85 compatibility invokes.
- The typed invoke enum/envelope and Files/Recording discriminators and limits were compared directly with the base. The moved `office.export` implementation is unchanged, including user downloads, accepted-only assistant exports, revision validation, and the Library result.
- Calendar plugin source, activation and approval wiring were not edited. Chat now supplies prompt/redaction assembly and resume policy through feature functions, and Electron and HTTP use the same delivery capability. Registry dispatch supplies typed invocation through callbacks. Existing sender checks, command aliases, caller attribution and approval behavior are unchanged. Antigravity setup approval is still registered and enforced in the host, with readiness policy provided by the bundled engine adapter.

## Seams for Wave 1B

- **M1 · Files and Library.** `@difm/contracts/files` owns the Files DTOs and an upload-parameterized transport; `bindFilesActions` supplies stable renderer callbacks, and `pageContextMarks` exposes entity, tab and folder-tree producers.
- **M2 · Tasks.** `@difm/tasks` owns the read-grant and receipt flow behind a connection-shaped callback port. Task and schedule adapters retain the checked sender and existing query/navigation callbacks.
- **M3 · Documents, Office and Views.** `@difm/notes-office/tools` owns `officeExportAction` and receives read/check/save callbacks; typed dispatch and browser download effects are distinct host adapters.
- **M4 · Calendar and Meeting.** `@difm/contracts/calendar` and `@difm/contracts/recording` are the transport entries; `bindMeetingActions` supplies a stable capture port and a separate command callback.
- **M5 · Chat and Extensions.** `ChatDelivery` and its continuation are neutral host capabilities. Chat owns prompt/resume policy, Extensions owns the skill review action, and the bundled Antigravity adapter supplies the ready check without owning command registration.
- **M6 · Admin, Messaging and Vault.** Checked IPC adapters accept the same registry dispatch and sender callbacks in both hosts. Messaging owns audio preference validation and operations, with the host supplying settings and provider invocation.

## Risks

Linux build and static evidence only. Mac demo flows, microphone permissions, File uploads in the running app, and real-engine authorization were not exercised. Calendar remains optional under its existing binder. The optional browser audio loader currently names the one shipped browser provider, Browser Speech. A new browser provider must register a modeled host entry. Compatibility facades for downstream slices and the approved canvas freeze remain in place.

## Changed-path manifest

Git status with rename detection, relative to repository root.

```text
M	apps/desktop/eslint-renderer-effects.mjs
M	apps/desktop/scripts/dev-app.ts
M	apps/desktop/src/contracts/audio.ts
M	apps/desktop/src/contracts/bridge.ts
A	apps/desktop/src/contracts/chat-delivery.ts
M	apps/desktop/src/contracts/commands.ts
A	apps/desktop/src/contracts/files.ts
M	apps/desktop/src/features/files/contracts/index.ts
M	apps/desktop/src/features/files/renderer/FilePreview.tsx
M	apps/desktop/src/features/files/renderer/FilesPage.tsx
M	apps/desktop/src/features/files/renderer/FolderPanels.tsx
M	apps/desktop/src/features/files/renderer/FoldersWorkspace.tsx
M	apps/desktop/src/features/files/renderer/LabelsEditor.tsx
M	apps/desktop/src/features/files/renderer/ViewerPage.tsx
M	apps/desktop/src/features/files/renderer/folder-drag.ts
M	apps/desktop/src/features/files/renderer/use-files-page.ts
M	apps/desktop/src/features/files/renderer/use-files.ts
M	apps/desktop/src/features/files/renderer/viewer-session.ts
M	apps/desktop/src/features/meeting/contracts/index.ts
M	apps/desktop/src/features/meeting/renderer/capture.ts
M	apps/desktop/src/features/meeting/renderer/recording-controls.tsx
M	apps/desktop/src/features/meeting/renderer/review-draft.ts
M	apps/desktop/src/main/audio.ts
M	apps/desktop/src/main/chat-ipc.ts
M	apps/desktop/src/main/commands/gemini-tools.ts
M	apps/desktop/src/main/commands/navigation.ts
M	apps/desktop/src/main/commands/page-entities.ts
M	apps/desktop/src/main/commands/service.ts
M	apps/desktop/src/main/composition/bridges/admin-dashboard.ts
M	apps/desktop/src/main/composition/bridges/views-documents.ts
M	apps/desktop/src/main/composition/index.ts
M	apps/desktop/src/main/composition/slices/meeting.ts
M	apps/desktop/src/main/composition/transport/chat.ts
M	apps/desktop/src/main/composition/transport/command-routes.ts
A	apps/desktop/src/main/composition/transport/renderer-invocation.ts
M	apps/desktop/src/main/composition/workspace.ts
M	apps/desktop/src/main/desktop-agent-runtime.ts
M	apps/desktop/src/main/desktop-chat-main.ts
M	apps/desktop/src/main/external-mcp-ipc.ts
M	apps/desktop/src/main/memory/ipc.ts
M	apps/desktop/src/main/plugins/ipc.ts
M	apps/desktop/src/main/plugins/skill-learning-ipc.ts
M	apps/desktop/src/main/scheduler-wiring.ts
M	apps/desktop/src/main/task-runner-external.ts
M	apps/desktop/src/main/tasks/ipc.ts
M	apps/desktop/src/main/trash/ipc.ts
D	apps/desktop/src/main/views/commands.ts
M	apps/desktop/src/main/views/embedded.ts
M	apps/desktop/src/renderer/App.tsx
M	apps/desktop/src/renderer/audio/browser-provider.ts
M	apps/desktop/src/renderer/bridge.ts
M	apps/desktop/src/renderer/components/AppSidebar.tsx
M	apps/desktop/src/renderer/components/AssistantLauncher.tsx
A	apps/desktop/src/renderer/composition/audio-provider.ts
R060	apps/desktop/src/features/command-gate/renderer/index.ts	apps/desktop/src/renderer/composition/command-effects.ts
M	apps/desktop/src/renderer/composition/documents.tsx
A	apps/desktop/src/renderer/composition/page-context.ts
A	apps/desktop/src/renderer/composition/typed-invoke.ts
M	apps/desktop/src/renderer/composition/views-design.tsx
M	apps/desktop/src/renderer/shell/workspace-viewers.tsx
M	apps/desktop/src/renderer/views/EmbeddedEditor.tsx
M	apps/desktop/src/renderer/web/browser-bridge.ts
M	apps/desktop/src/web-host/chat-http.ts
M	apps/desktop/src/web-host/request-files.ts
M	apps/desktop/src/web-host/rpc-http.ts
M	development/quality/guard-baseline.json
A	development/refactor-finish-m0-report-2026-12-08.md
M	development/scripts/check-transport-contracts.ts
M	development/scripts/guard-negative-fixtures.mjs
M	development/scripts/lib/guard-boundaries.mjs
M	development/scripts/parity-inventory.ts
M	features/chat/src/adapters/chat-host.ts
M	features/chat/src/adapters/chat-session.ts
M	features/chat/src/adapters/index.ts
A	features/chat/src/adapters/turn-transcript.ts
M	features/chat/src/core/index.ts
A	features/chat/src/core/turn-prompt.ts
M	features/extensions/src/tools/index.ts
A	features/extensions/src/tools/skill-review.ts
A	features/messaging-notify/src/core/audio.ts
M	features/messaging-notify/src/core/index.ts
M	features/notes-office/src/tools/index.ts
R084	apps/desktop/src/features/command-gate/main/index.ts	features/notes-office/src/tools/office-export.ts
A	features/tasks/src/core/external-read.ts
M	features/tasks/src/core/index.ts
M	features/views-design/src/tools/views/commands.ts
M	package.json
M	packages/contracts/package.json
A	packages/contracts/src/audio-mime.ts
A	packages/contracts/src/audio.ts
A	packages/contracts/src/chat-delivery.ts
M	packages/contracts/src/files.ts
M	packages/contracts/src/gemini-tools.ts
M	packages/contracts/src/index.ts
A	packages/contracts/src/recording.ts
R087	apps/desktop/src/features/command-gate/contracts/index.ts	packages/contracts/src/renderer-command.ts
M	plugins/agent/antigravity/workspace-tools.mts
```
