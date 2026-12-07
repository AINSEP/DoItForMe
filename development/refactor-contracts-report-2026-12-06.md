# R1a shared contracts and cycle cleanup — 2026-12-06

Compared with the start of this job at `a5305951`. The trusted guard base is `bc7baabc`.

## What moved

- `@difm/contracts` is a private pnpm workspace and a desktop production dependency. Its only export selects live source in Vite serve, the IDE and the parity source launcher. The TypeScript build graph supplies declarations and emitted ESM to Electron main, the Node web host and the production renderer build. No app, React, Electron or Node imports enter the package.
- The package owns built-in panel descriptors, the navigation model, workspace panel assembly, sidebar ordering and move schemas, saved and plugin page route descriptors, and the native dialog catalogs and title helper. Native dialog wiring stays in main. Browser-only route defaults that read `location` stay in renderer wrappers. Sidebar order, route IDs and aliases, and native dictionary precedence were preserved.
- Shared contracts now own File request, route and viewer DTOs, task location, First Call page snapshots and their schema dependencies, workspace context and agent-destination validation. App adapters still own File upload, selection publication, DOM capture and actual navigation. The existing app File upload bridge keeps the host `File[]` type. Files, Chat, command, task and notification channel constants moved without changing their wire values or the sandboxed preload literals.
- The package exposes small Settings, health and extension contribution types and a catalog type over the existing command definitions for R1b and Wave 2. No dispatcher, parallel registry or feature package was added.
- ShellChrome, IconButton, PageLayout, WorkspaceDialog and shared Notes helpers moved to `renderer/shared/`. ShellChrome accepts the notification bell as a slot, and moved views default to the same hooks via props. The frozen ViewCanvas still gets its icons through a compatibility export at the old ShellChrome path. All 13 frozen files, preload sources and the parity manifest are byte-identical.

## Cycles and guard debt

The built-in navigation metadata no longer points back to the renderer panel barrel for its type. The First Call renderer no longer imports the Files feature for its viewer type, and app workspace contracts no longer depend on the Files or Tasks Run feature for route context. Moving Calendar, Files and Meeting dictionary data off their renderer barrels removed rendering dependencies from i18n. The File Viewer now publishes selection through a renderer-only shared module without importing the context reader that reaches Files. Together these changes eliminated the 20-module renderer runtime SCC.

The Tasks → Task Runner UI edge remains one-way. The reverse query edge went from one to zero. Both Tasks → Notifications (one) and Notifications → Tasks (three) went to zero by sharing query, error and hash helpers without importing either page tree. These are directory-level cycles, separate from file SCCs.

| Measure | Before | After |
| --- | ---: | ---: |
| Direct main-to-renderer imports, including type-only | 14 | 0 |
| Renderer modules reachable from production main | 21 | 0 |
| Boundary findings, excluding cycle edges | 88 | 81 |
| Boundary findings, including cycle edges | 422 | 348 |
| Runtime cyclic directed edges | 37 | 4 |
| Additional cyclic directed edges in the graph with types | 297 | 263 |
| Runtime SCCs | 3 | 2 |
| SCCs in the graph with runtime and type edges | 11 | 9 |
| Dependency-cruiser circular edge diagnostics | 201 | 166 |
| Total guard allowance | 1,698 | 1,615 |

SCC counts are for cyclic components and use the guard's directed edges. Remaining runtime SCCs are the pre-existing editor controls and OCR worker pairs.

`pnpm run guards:prepare` removed 83 exact findings and added none. The reductions were 34 type-cycle edges, 33 runtime-cycle edges, eight hook-injection findings, six impure-contract imports, one legacy feature-to-feature import and one renderer effects finding. No guard, threshold, exemption, original size snapshot or frozen path changed.

## Cloud verification

- Node 24.22.3 and pnpm 10.33.2. Frozen installation passed for all 17 workspaces.
- `DIFM_GUARD_BASE=bc7baabc pnpm run gates` passed parity, turn-one tool checks, desktop typecheck, main/preload and renderer builds, the exact guard comparison, and the playbook check for 538 fixture names.
- `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. Parity output matched the starting checkout with 601 routes and IPC actions and zero classification errors. The assembled English and Spanish dictionaries matched entry for entry in merge order, with 3,535 entries total. The eight Spanish catalogs used by native dialogs and their title helper moved byte-for-byte.
- `pnpm --filter difm-desktop run build:web` passed. The emitted host started with plain Node and a disposable profile, and served the document, renderer entry and live contracts source with HTTP 200. This was an HTTP smoke check, not an interactive UI run.
- No test suites, evals, journeys or packaged installer builds ran. Owner UI and real-engine chat checks are pending on the Mac.

## Owner Mac hand-check

Use disposable data and a free browser-mode port other than 5176. Repeat the native-dialog and preload checks in Electron with a disposable profile. Try the equivalent request in both the main chat and the docked assistant and confirm that approval or human-only steps still behave as before.

| UI check | Equivalent in-app chat check |
| --- | --- |
| Open Dashboard, Folders, Docs and Custom from the sidebar. Drag a sidebar section and a page, reload to verify the saved order, reset it, then try Back and Forward. Check an unknown hash and existing Files, Library and Office aliases. | “List the sidebar. Move Schedules after Calendar, open Docs, go back, then reset the sidebar.” Check the actual active page and order. |
| Open an item from a named folder, select text or a PDF field in the viewer, then switch to full Chat. Check the viewer Back target and a legacy Library/PDF link. | “Which folder, file, page and selection did I have open? Return to that folder and reopen the same file.” Verify context works both in place and after switching to full Chat. |
| Open a task from the notification bell. Check its details, run controls and list filters. Open a schedule-run notification and check the selected run. | “Open that notification's task and show its status and run details. Then open the schedule run from the other notification.” Confirm the same records and filters. |
| Check a Notes link and an embedded image, a shared dialog's labels, and the native Open, Save and approval Cancel buttons in English and Spanish. Verify preload can invoke a command and receive a change event. | “Open the linked document from this note and show its context. Open the same export flow so I can cancel it.” Confirm chat uses the same action without bypassing approval or the native dialog. |
| Open an existing Design board and saved or pinned View. Check that each canvas loads and the legacy controls are present. | “Open this board, then open the pinned view by name.” Confirm the correct hash and canvas after each request. |
