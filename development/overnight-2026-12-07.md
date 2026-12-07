# Overnight 2026-12-06 → 07: refactor status

Branch `codex/refactor`, head `ccf6c7b4`, all on origin. Every job below passed `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `guards:fixtures` in Codex Cloud. Total since the base: 1,629 files changed, +54,227 / −43,938 lines.

## Done
- **Wave 2 (all 10 slices).** Batch 1: chat, secrets-vault, notes-office. Batch 2: tasks, messaging-notify, extensions, documents. Batch 3: admin (includes the memory view and `diagnostics.memory.get`), views-design.
- **Main merged into codex/refactor** (`d5c0ea32`). Main's 18 commits came in, including the stricter AINSEP turn policy. The merge dropped eight rationale comments; the FFmpeg job restored them (`07a2db20`).
- **Wave 3.**
  - R3a storage: one transaction helper; hand-written transactions went from 18 to 0. App Values, Saved Charts and Tool Activity use Jini migrate.
  - R3b Jini UI: only the RecurringSchedulePicker swap was possible (daily, weekday and weekly schedules). The pinned Jini 0.7.6 lacks the rest; see `development/jini-requests-ui-swaps-2026-12-06.md` and the report for which ones 0.7.8 unblocks.
- **FFmpeg Transcode plugin removed.** Library video thumbnails still work, and old settings that name the plugin still load.

Reports: `development/refactor-<job>-report-2026-12-06.md` on codex/refactor.

## Waiting for the owner
1. **Opus bug sweep** of `bc7baabc..codex/refactor`, slice by slice (owner's plan for this morning).
2. **Jini 0.7.8 upgrade OK.** It's on npm (Tovu). It unblocks Wave 4 and more R3b swaps.
3. **Mac UI checks.** Each report lists exact prompts. The merge-main report's "Owner morning review" section lists the unverified items: AINSEP with real engines, native sticky windows, packaged Design.
4. **Evals, then the merge to main** (on request; main pushes need an OK).
