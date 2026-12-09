# Brief: fix the tool-coverage failures after readable slugs (2026-12-09)

Main 14f82067 (merge of codex/readable-slugs 611a9339) is red in CI's `tool-coverage` job. Gates and `test` pass. Failing:
- `development/tool-coverage/behavior-b.test.mjs`:
  - "Find, open, edit, undo and trash a specific to-do without touching its neighbor": a deep-equal on the record now sees a new `slug: 'coverage-print-pickup-backup'` field.
  - "Save scoped answers and a domain note, then import only a reviewed tracker row": same, with `slug: 'coverage-tracker-existing'`.
- `development/tool-coverage/behavior-e.test.mjs`:
  - "The live chat returns its user message, search link and only its granted reference": it expects `message=<uuid>` in the link.
  - "Inbox reads the exact saved proposal and returns a review link without deciding": it expects the proposal UUID in the link.

## 5 Whys
1. Why red? Four assertions expect the pre-slug shapes: no `slug` field, and raw UUIDs in links.
2. Why did the branch ship that? Its job ran only targeted tool-coverage files, not the full suite CI runs. The branch's own CI run on 611a9339 was red too.
3. Why only targeted? The brief didn't require the full CI-equivalent set. The job also ran gates with `DIFM_GUARD_BASE` set to its own commit (d27f3d41), not the base branch.
4. Why did it still merge? The coordinator merged on the report without checking the branch's CI run.
5. Root: no rule that a branch must be green in CI (all three jobs: gates, test, tool-coverage) before merge, and no required "full suite" step in briefs. Layer: app process (DIFM brief template + coordinator merge check). It is fixed in the common brief rules and the coordinator check.

## Do
1. Decide per assertion. Is a link/ID shape change intended (readable slugs are the product decision)? Then update the test so it checks that the link RESOLVES to the exact expected record ID. Do not just swap UUID for slug text. Include `slug` in the expected record shape where the record now carries it.
   - If a link that should be an exact, stable deep link (message, approval, proposal) dropped data a consumer needs, fix the product instead and say why.
2. Run the FULL tool-coverage suite exactly as CI does (see `.github/workflows/`), plus `pnpm test`, `DIFM_GUARD_BASE=611a9339 pnpm run gates` and `pnpm run guards:fixtures`. Everything must pass.
3. Commit with a `Root: …` line (AGENTS.md 5 Whys).

## Report
Write `development/slug-coverage-fix-report-2026-12-09.md`: each assertion, intended or regression, the change, and the full-suite result.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=611a9339 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only your own branch. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
- 5 Whys: root-cause every bug before fixing it (AGENTS.md Rules). Put a `Root: …` line in every fix commit message.
