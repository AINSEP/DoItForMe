# Document command migration assessment

Compared against `origin/main` at `18b6ab25e8f625ec3c170318e1329524cdc1929c` and the published Office 0.7.60 package. Checked both Jini capability indexes and tested a locally built `@jini-ai/office` tarball from [Jini PR 931](https://github.com/AINSEP/Jini/pull/931) at `889817df49c287596ce31fcc7f8dd713ca383733`. The Office tarball was installed only in the Cloud dependency tree. Dependency manifests and the lockfile retain the published version.

| Command | Change or remaining gap |
| --- | --- |
| `doc.read` | Bound the exported `readFormatting` for opt-in formatting and picture descriptions on a stored or live document. Optional `section` narrows the formatting. The app's text projection retains checklist markers, the 40,000-character text limit, the 500-heading limit and the 220-character heading limit. Jini's `createDocCommands().read` still lacks bounded checklist-aware text. The reply includes Jini's bounded formatting entries and truncation flag. The package's whole-document element metadata has no corresponding response limit. |
| `doc.replace_section` | The command already uses Jini's `patchDocument` for its text patch. Updated the Spanish regression to omit its original table and check that the rewrite still has one original table, the same picture, text alignment, color and font, and an untouched next section. The new patcher restores omitted tables at the end of the replacement section. When given replacement Markdown with an existing table, it adds a second table even when the supplied table is semantically identical. An explicitly changed table also leaves the old table behind. Published 0.7.60 produced exactly one table in both explicit cases. Migration to `createDocCommands().edit` is blocked pending section replacement that distinguishes omitted tables from tables supplied in Markdown. The app registration is retained. The tested package's patcher behavior also needs to be resolved before upgrading the published package. |
| `doc.insert_image` | Jini now registers HTTPS insertion and uses top placement. The tested `registerDocImageCommand` accepts a `source` up to 512 characters and exposes no placement argument. Main accepts a guarded public HTTPS `url` up to 2,048 characters, supports top, numbered-section and append placement, and serves a user-only toolbar read. Retained the app command. The missing capability in `registerDocImageCommand` is a configurable wire schema/URL limit and optional placement. The app continues to enforce its network and image limits. |
| `doc.undo` | Bound `createDocCommands().undo` to the app's editor, live request and ownership ports. Jini settles a dirty draft before undo. The host permits that save only when the current run owns the draft, confirms the saved revision and clean pending state, and revalidates access before the persisted undo. The app still tracks the ownership of persisted suggestion batches. The scoped host supplies the two document operations that undo uses. Its accepted content is tracked in app history. |
| `doc.save`, `doc.export` | Retained main's command paths. Jini provides generic `createDocCommands().save` and `.export` with an optional live ownership hook. These APIs delegate persisted suggestion review policy to the host. The app still authorizes explicit save of the open draft, tracks which run authored a persisted suggestion batch, requires review before export, and restricts the local save and download variants to user callers. |

Approval policy is unchanged. The tested document commands keep their existing access and suggestion-review checks, and document edits retain their local-reversible risk.

Jini check: `@jini-ai/office/docs` supplied `readFormatting`, `createDocCommands().undo` and the existing `patchDocument` binding. The current `registerDocImageCommand` and section-edit behavior require the upstream changes described above.

The pull request remains a draft. GitHub CI may fail until the replacement exports and patch behavior are available in a published Jini release.

## Cloud verification

Jini Office and its build prerequisites built successfully. Only Office was packed. Pre-push Oxlint, tsrs and changed-file guards passed. The 32 focused tests passed, covering the Spanish rewrite, image checks and top placement, checklists, live undo and suggestion review. A command-level read probe confirmed both the document response limits and the optional section formatting with picture descriptions.

| PR workflow step | Result |
| --- | --- |
| Checkout, all three jobs | Passed locally. Full app checkout from the verified PR base. |
| Node setup, all three jobs | Passed with Node 24.22.3. |
| Install headless system dependencies | Failed. The Cloud guest has no privileged apt access. |
| Enable pinned pnpm and find the store | The Corepack shim failed because the runtime directory denies writing the symlink. The published pnpm 10.33.2 archive ran and reported its store. |
| Cache dependencies | GitHub-hosted action. Skipped while the PR is a draft. |
| Frozen workspace install | Passed. The local Jini tarball was applied to the dependency tree afterward. |
| Run gates | Passed after fixing the portable declaration type and routing the undo refusal through the app's shared error formatter. |
| Run guard fixtures | Passed. |
| Install pinned Playwright Chromium, both jobs | Failed in both runs. The Cloud network returned HTTP 403 for the download. |
| Install FFmpeg | Failed because sudo is unavailable. An existing FFmpeg installation was usable. |
| Run the full test suite | Failed with 1,986 passes and 15 missing-Chromium failures. Ten passed on retry with the existing system Chromium. Five tests call Playwright's default browser directly and remain unverified. |
| Run tool coverage | The first attempt failed because Xvfb was absent. Passed on retry with workspace Xvfb and system Chromium. All 563 executable tools were covered with zero failures. |
| Upload tool coverage diagnostics | Cloud generated the diagnostics. The GitHub-hosted upload was skipped because the PR is a draft. |

Coverage, package smoke and the manually dispatched task workflow have no PR trigger.
