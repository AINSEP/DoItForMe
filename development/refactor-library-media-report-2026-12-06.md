# R2 Library–Media pilot — 2026-12-06

Started at `ae8f2edb` on `codex/refactor` and rebased onto R1d at `8adcffee` before final verification. The Library and Media pages, content-addressed storage, image editing, local OCR and extraction now live in the private `@difm/library-media` workspace. Files remains the separate folder browser and viewer. The old `@difm/library`, `/node` and `/sqlite` entries were retired, including their demo and host callers.

## What moved

| From | To |
| --- | --- |
| `packages/library/src` | `features/library-media/src/core` for catalog rules and storage ports, `src/adapters` for blobs, SQLite, file sniffing, previews, media workers and SVG. |
| Desktop `main/library-wiring.ts`, `main/library` and `main/ocr` | Feature adapters for migrations, scan state, rasterization and review saves, core for OCR text and extraction rules, and `./tools` for commands and run context. The app retains start/bind wiring, native dialogs, the video protocol and bridges for app-owned resources. |
| Desktop `renderer/pages/library` | Feature Library page, task links, media previews, Scan & extract and their relative styles. The app route injects navigation, page context and upload controls. The linked Notes document pane is a shared app bridge, with its original CSS. |
| Desktop Library, media, OCR and chat-source DTOs | Pure `@difm/contracts` for types and wire values shared across slices. The Library Spanish catalog lives in the feature core and keeps its native and renderer merge positions. |
| Desktop Library, OCR, Media and transcription commands | One Zod catalog under `./tools`. Sheets and PDF still bind as Documents. Library supplies visibility, raster and review-save ports through composition. Transcription credential access and the optional Vision engine remain app bridges. |
| Admin Trash's Library persistence | Feature adapter for the deletion/cleanup queue and classification, with the app bridge contributing registration, restore visibility and change publication. Settings keeps the existing Trash and navigation controls. |

The app binds the catalog through `main/composition/slices/library-media.ts` and the shared composition manifest. The existing dispatcher receives the same commands from checked IPC, authenticated browser RPC and the assistant MCP projection. There is no separate procedure registry. The two Library request/drop wires project to 23 typed actions. Library change events and native and browser media streaming remain transport ports. The other six Notes-owned legacy `difm:library:*` wires are unchanged. Files, Notes, Tasks, Chat, Documents and Views receive the same narrow app-facing operations and preserve their route aliases, data, sharing and review checks.

## Template for the next nine slices

1. Run `node development/scripts/scaffold-feature.mjs <name>`. Use the five source-first exports from the generated private manifest. Keep the pure service and ports in `.`, concrete I/O in `./adapters`, Zod command definitions and risk in `./tools`, views with hooks as props in `./react`, and memory doubles plus factory-parameterized contracts in `./testing`. Library supplies `runLibraryRepositoryContractTests(factory)` with a memory/SQLite example. Production never imports testing.
2. Declare actual direct imports, including type imports. Let the integrator add the feature to the desktop's production dependencies and `tsconfig.workspaces.json`, update the pinned pnpm lockfile and add one `bind<Name>` to the composition manifest. The workspace glob, root strict base and TypeScript version already exist. Use `tsconfig.build.json` in `tsc -b` for declarations/ESM and the separate no-emit source config for the IDE. The shared build copies relative assets after compilation. Clear both `dist` and build info when verifying a clean build.
3. Keep live source opt-in. Vite serve and web middleware resolve the feature's real core and React source directories. The browser dev host and other explicit source launchers use `node --conditions=@difm/source --import tsx`. Desktop dev main and the production web host use freshly emitted ESM. Vite production uses emitted JS and relative assets. No global flag, cross-workspace alias or preload loader change is required.
4. Expose feature actions through the existing dispatcher. Add pairwise app bridges and typed shell contributions. Keep picker/drop, transfers, events and streams as host concerns. Run `pnpm run features:check` after emission and the full gates for dependency direction, hook injection, CSS, i18n, command parity and the debt ratchet.
5. Stage the real app with Electron Builder from an isolated install. Verify production package resolution under the app's ASAR without workspace links or feature sources, relative renderer and plugin assets, and the actual worker/native execution paths. Builder's dependency collector does not honor the npm `files` field, so the pilot excludes its source and build metadata explicitly. Library's optional Sharp adapter lives behind `ImageProcessor`. A missing native adapter fails that capability with a typed error. The OCR and image worker entry resolver uses live TS in explicit source mode and on-disk unpacked JS in the artifact. Keep the Tesseract worker's own Node worker, core WASM and English trained data together.

## Guard ratchet

Trusted base `bc7baabc`. Measured against source-only findings, with generated browser-host output outside the checkout. No allowance was added, no guard or exemption was loosened, and the 13 frozen files are byte-identical at their original paths.

| Measure | At `ae8f2edb` | R2 + R1d |
| --- | ---: | ---: |
| Exact guard allowance | 1,539 | 1,429 |
| Boundary findings, including directed cycles | 274 | 225 |
| Boundary findings, excluding directed cycles | 79 | 78 |
| Runtime cyclic directed edges | 4 | 2 |
| Additional type-cycle directed edges | 191 | 145 |
| Dependency-cruiser circular diagnostics | 106 | 75 |
| Hook-injection findings | 863 | 818 |
| Renderer-effect findings | 219 | 209 |
| Cognitive-complexity findings | 34 | 30 |

`DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare` dropped 105 exact findings from the 1,534-entry R1d allowance.

- 46 type-cycle edges from extracting Library/OCR and replacing app coupling with ports. By original source, the drops were Library wiring/tools/IPC (13), OCR modules and worker parent (13), Slides (8), desktop Chat/Phone (5), Trash (3), and one each from Memory wiring, Notes, Sheets and Views.
- 45 hook findings across DocumentPane (4), LibraryPage (9), MediaPreview (3), TaskFiles (6) and the four Scan views (23).
- 10 renderer-effect findings across the linked document pane (1), Library page (2), media playback (1), task links (2) and scan dialog (4).
- Two directed OCR worker-cycle edges, one Files-to-app-private import, and one OCR label-matching complexity finding.

R1d added a separate error-only ratchet before this rebase. The pilot removed 22 of its 603 findings. Catches that ignored the error fell from 432 to 417, and uncataloged catch copy fell from 153 to 146. Specific error copy stayed at 18. The drops cover native save, Vision OCR cancellation/reply parsing, SVG repair, OCR worker and cleanup, file sniffing and text decoding, FFmpeg and Sharp, thumbnails, scan form errors and Library command refusal copy. The adapters classify expected optional failures and the host composition passes actual repair/cancel failures to R1d's reporter.

## Cloud verification

- Node 24.22.3 and pnpm 10.33.2. A separate clean source tree passed a frozen dependency install, workspace and desktop builds, and feature conformance. The host and feature no-emit source configs also typechecked. An isolated scaffold invocation produced the five layer entries and both tsconfigs.
- Electron Builder 26.18.0 built a Linux x64 directory artifact for Electron 43.8.13. From the staged executable in Node mode, all five exports resolved from emitted workspace files in ASAR with no feature sources or workspace symlinks. Library and Scan CSS, relative renderer assets, bundled plugin and companion resources, the Linux Sharp native binary, unpacked workers, OCR WASM and English trained data were present. The staged artifact generated a PNG with Sharp and recognized “LIBRARY PILOT” with installed data.
- Both the emitted browser host under plain Node and the explicit live-source launch passed the same loopback hand-check with disposable profiles. It covered auth and input rejection, multipart import, task attach/unlink, tags and visibility, thumbnail and media dimensions, local OCR and preview, saving an extraction as a Sheet, Trash delete/restore, byte-for-byte video playback transfer, Library change events, and Vite serving the feature TSX and CSS.
- After the R1d rebase, both `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. Route parity checked 603 routes and IPC actions with zero classification errors. Transport, turn-one MCP, typecheck, main/preload and renderer builds, feature conformance, both exact ratchets, and the 538-name playbook fixture gate passed.
- No automated test suites, evals or journeys ran. The Linux artifact check did not launch the Electron renderer or a real chat engine. Interactive UI, native dialogs, real-engine chat and Mac/Windows packaging remain owner checks.

## Owner Mac hand-check

Use disposable data, browser mode on a free port other than 5176, and a separate Electron profile. Repeat the chat requests in both full Chat and the docked assistant, including once after moving from the viewer to Chat.

| UI and staged check | Equivalent chat check |
| --- | --- |
| Open Library, Media, Documents and the legacy Library/PDF/Sheets links. Import by picker and drop, search and filter by tag, paginate, and open the same image/document from Files and Library. Check both English and Spanish. | “What file or page am I on? Search the Library for this tag, open the matching item, and tell me its current selection.” Compare routes, Back and context after returning from Chat. |
| Upload a disposable text/image attachment. Link, detach and reattach it to a task. Verify task references, downloads, Notes backlinks and the Custom view/Slides asset pickers. | “Read this attached file, find what uses it, link it to this task, then propose removing the link.” Verify one review for destructive detach and no read of an unshared or unattached sibling file. |
| Open a staged photo and local PDF, check thumbnails, image dimensions and video playback, then crop/resize/convert, reject once, apply and undo. On the packaged app, confirm the Sharp native binary loads and no asset path falls back to the worktree. | “Inspect the selected image and prepare a crop. After I apply it, undo it.” Verify revision checks and that the user still reviews the exact preview. |
| With networking off, scan a disposable English photo and a PDF range in the staged Mac build. Preview source regions, edit/reject cells, save to Sheets and open the saved item. Separately exercise the signed-in Vision option and a bundled transcription provider if configured. | “Run local OCR on these two shared pages and prepare a table. Show me where to review it.” Check that saving requires review and that sending a recording still requires confirmation for the exact provider and file. |
| Move a file to Trash, restore it, and verify its links and original viewer URL. For a disposable item, also confirm purge and that a blob shared with another item remains. Verify Settings' Trash retention control. | “Find this Library item, propose moving it to Trash, then find and restore it.” Check Cancel and Approve paths and the separation between recovery and permanent purge. |
| From the staged Mac app, open the renderer from its installed path. Inspect the relative CSS/fonts/PDF worker, bundled plugin/companion resources and preload event teardown. Check the unpacked OCR worker, WASM, language data and architecture-matched Sharp binary. | On the installed app, ask for the same Library/OCR actions and ensure the tool inventory and approval flow are intact. |
