# Small fixes 1223e

None of the parts was already done. Checked code commit: `79c83207`.

## Parts
1. **Guide pages.** Learning, Connectors and Notes had none. Added `learning.json` and `connectors.json` (English, Spanish; command ids checked against the registry). `pnpm run parity` now fails on a screen with no page or a stale exemption. Notes is the one listed exemption. Test: `guide-pages.test.mts`.
2. **`files.list` folder names.** Only full paths matched. A unique folder name now works, a shared one is refused with the full paths, and a full path wins. Test: `files-list-folder.test.ts`.
3. **To-do search.** It read titles only. It now reads notes too, for the screen and the assistant. Test: `features/tasks/src/testing/query.test.ts`.
4. **`doc.read` ticks.** Checklist items now read `- [x]` / `- [ ]`, nested ones included. Plain lists are unchanged. Test: `document-checklists.test.ts`.
5. **Unmerged tests.** Brought over learning, memory, notifications and OAuth storage tests.
   - Left out tests that repeat desktop ones, including the whole memory write-policy file.
   - The OAuth `save` tests expected it to create a grant. It now only updates a saved one, which `vault-mcp.test.ts` covers, so only the new cases remain.
   - Real bug, fixed: the reworded "only an applied change" refusal had no Spanish text.
6. **Coverage table.** The phone row now says built, not proven (paired Telegram or WhatsApp), and the totals match.
7. **Desktop app at 960 px (Xvfb, throwaway profile).**
   - (a) Text was readable in light and dark (lowest contrast 5.1:1) and no colour ignored the theme. Fixed: hovering the chosen segment removed its highlight. Test: `segmented-hover.test.ts`. Pills and boxes that need data were measured as injected markup using the built CSS.
   - (b) A linked note saved from the Library's editor opened.
   - (c) Font, size and colour survived close, reopen and restart.

## Seen, not changed
- At 960 px with the assistant open, the Docs text-colour menu is cut off on the right.
- The Learning tabs are local state, so `navigation.selectSection` cannot switch them, and `tidy-up` is not a known section.
- Some skill-undo refusals and the "saved this memory by hand" text have no Spanish entry.

## Not checked
No AI chat tests or evals, no live Telegram or WhatsApp run, no macOS or Windows.

## Commands
The machine runs as root. Its Chromium build (1243) differs from the one Playwright expects (1255), so a scratch folder mapped the names via `PLAYWRIGHT_BROWSERS_PATH`. No browser was installed; Electron fetched its pinned binary on first use.

| Command | Exit | Counts |
|---|---|---|
| `pnpm run gates` | 0 | 833 routes, 0 classification errors |
| `pnpm run guards` | 0 | 34 findings in scope, none failing |
| `pnpm run guards:fixtures` | 0 | fixtures confirmed |
| `pnpm run features:check` | 0 | 11 workspaces |
| `pnpm test` | 0 | 1632 tests, 0 failed, 0 skipped |
| `pnpm run tool-coverage` | 0 | 177 tests, 0 failed; 527 of 527 executable tools covered |
