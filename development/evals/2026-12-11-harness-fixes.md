# 12-11 Sonnet re-run harness fixes

The two Action Items decision scenarios now paste the exact saved Office document's `DOC:` reference into the extraction and decision turns. This gives those turns the same source scope as an explicit reference in a user message. A missing or ambiguous title stops the fixture. The app's source gate and the cases' outcome checks are unchanged.

The denial recovery scenario can now click the live inline batch card's tagged cancel button. The harness only targets the pending card, does not submit a form's selected options automatically, and retains the framed MCP-UI decision path. Calendar cases were left to PR #32.

## Verification

- `pnpm install` completed in a fresh worktree.
- `node --test evals/lib/approval-card.test.mjs evals/lib/db.test.mjs evals/lib/scenarios.test.mjs` passed all 12 tests.
- `pnpm run check:quick` passed after building the required workspace dependency declarations. The first run in the fresh worktree could not resolve the dependencies' `dist` type exports.
- No full suites, live evals, or app instances were run.

## PR #33 rebase and rationale guard

- Rebased on `origin/main` and resolved the `evals/run.mjs` import conflict by keeping the local Calendar and Office document helpers.
- The standalone `scanWhy` check against `origin/main` reproduced all three reported findings. Restored the rationale beside the framed approval lookup, the surface read diagnostic, and the prompt send.
- `pnpm run check:quick` passed on the rebased changes.
- The standalone `scanWhy` check against `origin/main` returned zero findings after the fix was committed.
