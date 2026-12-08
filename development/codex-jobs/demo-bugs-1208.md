# Fix the 5 bugs the cloud demo run found, branch codex/rf-demo-bugs

Start from `origin/codex/rf-demo-cloud-run` at `bc9c57be`. Read `development/demo-cloud-run-report-2026-12-08.md`, section "Bugs found". Each bug already has a red regression test under `development/evals/demo-cloud-run-2026-12-08/regressions/`. Run each test first and confirm it is red. Fix the bug, then confirm it turns green. Never weaken an assertion.

1. **Reminder confirmation audit risk mismatch.** The card says `destructive`, but the stored `started` record says `external`. Write the record after assigning the prepared risk, or update it to match. See `packages/commands/src/index.ts:200` and `features/tasks/src/tools/schedules.ts:66`. Test: `regressions/reminders.mts`.
2. **`schedule.retryDelivery` is UI-only (iron rule).** Make it callable by the AI through the registry, with the same approval as the History page's Retry delivery button. It must retry the exact original delivery, with no new scheduler run. Add or keep its parity entry. Test: `regressions/reminders.mts`.
3. **Reopening a PDF just exported in this chat is denied.** The PDF access check must accept the chat's own `office-export` link, the same way it accepts `pdf-draft` and attachments. Keep refusing PDFs from other chats and unrelated files, and add a decoy test for both. See `features/library-media/src/adapters/office-exports.ts:10` and `features/documents/src/tools/pdf/access.ts:23`. Test: `regressions/document-export.mts`.
4. **The Sheets result is saved but not shown.** After a write to `Expenses!B6`, the mounted editor must select that worksheet and cell, so the user sees it. See `features/views-design/src/tools/views/embedded-tools.ts:166`. Test: `regressions/workbook-selection.mjs`.
5. **Slide artwork is re-encoded lossily before PPTX capture.** Export must keep the exact source pixels (`174,32,42` stays `174,32,42`). Use lossless image data, not the thumbnail path. See `apps/desktop/src/main/slides/assets.ts:10` and `features/documents/src/adapters/slides/render.ts:41`. Test: `regressions/slide-artwork.mts`.

Also move these 5 regression tests into the normal `pnpm test` suite, or a `node --test` path that `pnpm test` runs, so CI keeps them green from now on.

Report: `development/demo-bugs-report-2026-12-08.md`, with each test's red and green output.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=e480c10e6cf8fc4903a0c275b5eb2db0efee37b4 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/rf-demo-bugs. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
