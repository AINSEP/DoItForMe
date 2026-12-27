# Saved view editor fields

Verified against `origin/main` at `c81fd35d`. Saved views already open in Edit canvas, where Move block up, Move block down, Remove block, and the Container selector handle sibling order, removal, and reparenting. The existing block form also exposes Stack direction and alignment and Grid columns. Those paths stay as they are.

The Page settings button on the saved page and the fields in the advanced dialog use `@jini-ai/canvas/settings-form` to edit existing text, number, and boolean parameters. The field edits use the existing draft and revision-checked save. The assistant reads the page and revision via `view.get` and applies the same value changes with `page.update` and `setParam`. Legacy parameter names outside the command's key schema stay in the existing JSON editor.

- JINI GAP: Add a published A2UI page-editor operation and control to replace a layout container or change the root layout.
- JINI GAP: Add schema-form support for editable dynamic JSON maps and a page-level binding editor for source arguments, selectors, and refresh policies. The current data picker still handles the existing source choices.
- JINI GAP: Add multiline string support to the schema form so strings with line breaks can be edited without changing their line endings. These page parameters are editable in View JSON.

The installed `@jini-ai/canvas/views` editor has insert, move, remove, configure, and title operations. Its move and remove controls are internal to the page editor. The page document has an optional data model, but the editor has no operation to edit it. The existing JSON path remains available for these edits.

## Verification

- Gates, guard fixtures, and quick checks passed. The focused editor tests passed, including revision-aware saving and preservation of structured and legacy parameters.
- A throwaway browser session saved a text, number, and boolean setting from the saved-page dialog. The synthetic assistant read and changed all three through the existing commands.
- Tool coverage exercised all 562 executable commands. The full command failed one stopped-chat assertion. That test file passed on isolated runs against both the branch and the base. Local diagnostics were generated.
- The full test command exercised the native, workspace, and desktop groups. Browser tests that require the pinned Playwright Chromium could not launch it because the download returned HTTP 403. The browser fixtures with supported system Chromium overrides passed on retry.
- The privileged headless-library and FFmpeg install steps were unavailable. Tool coverage ran with user-local Xvfb and system Chromium, and FFmpeg was already installed. Node 24, pinned pnpm, and the frozen workspace install were verified locally. GitHub Actions caching and artifact upload are runner-only steps.

## PR #370 review follow-up

- The workflow guard, React hook check, gates, guard fixtures, quick checks, and eight view editor tests passed.
- Tool coverage passed with user-local Xvfb and system Chromium. It covered all 562 executable commands and generated diagnostics locally.
- The full test command completed all three groups. It passed 1,936 tests and reported 14 browser launch failures because the pinned Chromium download returned HTTP 403. All nine affected tests with a supported browser override passed when rerun with system Chromium.
- Node 24 and the pinned pnpm frozen install worked locally. The privileged headless-library and FFmpeg install steps failed because the workspace lacks privileged APT access. FFmpeg was already installed. Actions cache and diagnostic upload require a GitHub Actions run.

## Second review follow-up

Merged `origin/main` at `35f59a63`. Main's save contract validates literal binding values, while the editor's preliminary block check was validating the raw props. The preliminary check now uses the same literal values as the renderer and keeps widget configuration validation. Page settings can save a Markdown block with binding-provided text.

Main has no Page settings number field. On the PR branch, that field tracked an empty value by comparing the current number with its previous value. A valid View JSON edit now resets the number field state even if it keeps the previous number.

Jini's capability index and capability table identify `@jini-ai/canvas/settings-form` for the existing controlled fields and validation. Both fixes are in the app's draft handling. Both regression tests failed with the pre-fix editor and passed with the fix.

- The workflow guard, React hook check, gates, guard fixtures, quick checks, and all 10 focused editor tests passed. A disposable browser session saved both edits through the normal dialogs.
- Node 24, Corepack with pinned pnpm, and the frozen install passed. The privileged headless and FFmpeg install steps were unavailable locally. FFmpeg was already installed, local Xvfb worked, and both pinned Chromium downloads returned HTTP 403. Browser checks used system Chromium where the repository supports it.
- The full suite reported 1,981 passes and eight failures. The watch-window fixture passed on retry with its system Chromium override, and the WhatsApp and Telegram fixtures passed on isolated retries. Five desktop browser tests require the pinned Playwright browser.
- GitHub Actions caching and diagnostic artifact upload run on GitHub's runner.
- The tool-coverage build passed, but its first run timed out while starting the fixture host. The coverage runner passed on retry using the completed build, local Xvfb, and system Chromium. It covered all 562 executable commands and generated diagnostics locally.
