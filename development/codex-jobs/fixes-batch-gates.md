# Cloud check: codex/fixes-batch

Branch `codex/fixes-batch` combines 5 local Codex jobs. None of them ran gates, because the owner doesn't allow local checks:
- agy tools (43bf897e)
- show the result (156c08e7)
- HTML slides (c5f3f95d)
- folders layout (9fee403f)
- page-column top bar (f7d40250)
- plus 12 new eval cases in `evals/scenarios/workflows-hard.json`

The merges resolved conflicts by hand in these files:
- `contracts/live-document.ts`
- `development/parity/route-tool-parity.json`
- `renderer/App.tsx`
- `main/commands/page-controls.ts`. The `get_page_context` description moved here from the deleted `features/first-call/main/index.ts`.

## Do
1. `bash scripts/codex-cloud-setup.sh`, then `npm run gates`. Fix every lint, type and build error with the smallest change that keeps each feature's intent. Check the conflict files above first.
2. Check that `evals/scenarios/workflows-hard.json` loads with the eval loader, so the ids and check types are valid. Don't run the evals.
3. Hand-check in browser mode on its own port (never 5176), with a throwaway data dir and Playwright's bundled Chromium. Cover:
   - **Top bar:** back/forward plus Cmd+[ and Cmd+]; sparkle, key, gear and bell; the FAB and the sparkle stay in sync; the left nav and chat start at the top; the mic is gone from the bar; recording works from the composer's "+" menu.
   - **Folders:** the nav collapses to an icon rail, with a pin; the tree width; no cut-off names; one Viewer tab.
   - **Slides:** the editor and present views.
   - **Narrow window:** the drawer and the approval notice.
   Take screenshots.
4. Rules: no test suites, no evals and no journeys. Don't edit `@jini-ai/*`.

## Report
`development/fixes-batch-gates-2026-12-06.md` covers what failed, what you changed and the hand-check results with screenshots. Commit to this branch.
