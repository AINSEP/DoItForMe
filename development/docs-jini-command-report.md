# Document command migration assessment

Compared the draft with `origin/main` at `18609b75`, checked Jini's capability index and capability table, and exercised the installed `@jini-ai/office` 0.7.59 exports.

| Command | Finding |
| --- | --- |
| `doc.read` | Jini's `createDocCommands().read` accepts `formatting: true` and returns per-block formatting and picture descriptions. Its plain-text read omits checklist state and returns more than main's limits of 40,000 characters and 500 headings. `readFormatting` is internal to `@jini-ai/office/docs`, so the existing bounded checklist reader cannot call it directly. |
| `doc.replace_section` | Main's existing Jini patch binding carries compatible font, color, paragraph alignment and pictures. Jini's command reports discarded content in `formattingLost`. A table omitted from replacement Markdown is removed and reported as `1 table`. The app's current command does not expose that report. The regression rewrites the same Spanish section with its table included in Markdown and checks the text, formatting, table and original picture. |
| `doc.insert_image` | `registerDocImageCommand` takes a granted `source` of at most 512 characters and rejects `afterSection: 0`. Main accepts a guarded public HTTPS `url` up to 2,048 characters, supports top placement, and serves the user-only toolbar image reader. |
| `doc.undo` | `createDocCommands().undo` goes directly to the persisted revision. Main settles the active draft first only when the current run owns it. |
| `doc.save`, `doc.export` | Jini exposes an optional live draft ownership check. Main also tracks persisted suggestion ownership per run, requires review before export, and supports user-only local saves and downloads. The Jini operations delegate persisted policy to the host. |

Jini check: `@jini-ai/office/docs` exports `createDocCommands`, `registerDocImageCommand` and `patchDocument`. The existing app binding uses `patchDocument` for text edits.

JINI GAP: expose `readFormatting` independently or support a bounded checklist-aware text projection in `createDocCommands().read`. Preserve omitted tables during a section rewrite. Support live-draft settlement in `createDocCommands().undo` and the existing URL and top-placement contract in `registerDocImageCommand`.

The command migration is deferred. The changes update the section guidance and test the preservation the installed patcher already provides. The draft keeps main's access checks, suggestion review, save, revision, undo and export paths.

## Verification

The installed-package behavior probe passed. All 32 focused tests passed, covering the same-section rewrite, checklists, response limits, live undo and public image checks. Pre-push Oxlint, tsrs and changed-file guards passed.

| PR workflow step | Cloud result |
| --- | --- |
| Checkout (all three jobs) | Passed. Full checkout, draft branch and main merged. |
| Node setup (all three jobs) | Passed using Node 24.22.3. |
| Required headless system dependencies | Failed. Privileged apt is unavailable. |
| Corepack pnpm shim | Failed. The runtime directory denies the symlink. |
| Pinned pnpm version and store | Passed using the published pnpm 10.33.2 archive. |
| Actions cache | GitHub-hosted step. The draft workflow skipped it. |
| Frozen workspace install | Passed. |
| Workflow guard | Passed. |
| React hook baseline | Passed. |
| Gates | Passed. |
| Guard fixtures | Passed. |
| Playwright Chromium install (both jobs) | Failed twice. Cloud denied the download domain with HTTP 403. |
| FFmpeg install | Failed because sudo is unavailable. FFmpeg was already installed. |
| Full test suite | 1,985 passed and 14 failed because Playwright Chromium was missing. Nine passed on retry with system Chromium. The other five launch Playwright's default binary directly. |
| Tool coverage | The workflow command failed because Xvfb was missing. The retry used the completed Cloud web build, workspace Xvfb and system Chromium. All 563 executable tools were covered, with zero failures. |
| Upload coverage diagnostics | JSON and screenshots were generated in Cloud. The GitHub-hosted upload was skipped with the draft workflow. |
