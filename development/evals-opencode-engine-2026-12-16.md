# Evals on OpenCode (2026-12-16)

- `evals/run.mjs`: `--engine opencode` is accepted (validation message and current usage line updated). The old usage wording is kept below as an explicitly labeled historical block, the same way the pre-watch-window wording already was, because the why-comment guard compares exact normalized blocks against the trusted base.
- `evals/lib/drive.mjs`: `ENGINE_LABEL.opencode = 'OpenCode'`; the model still comes from `DIFM_EVAL_MODEL` (or `c.models[engine]`) as a regex on the Model menu.
- `evals/lib/scenarios.mjs`: `selectRuns` treats opencode like agy: it runs the Codex variant of a case and defaults `c.budget.opencode` to `c.budget.codex`. The existing agy comment stays verbatim (it is still true) so the guard keeps its rationale.
- `evals/lib/scenarios.test.mjs`: new opencode `selectRuns` case (Codex variant ids, Codex budget, claude-only cases skipped).

Ran only the touched test file: `node --test evals/lib/scenarios.test.mjs` -> 9 tests, 9 pass.

A direct `scanWhy` run over every file changed against the PR base (`eef05dae`) reported three `why/lost-rationale` findings before the fix and zero after it.

Not run: a real eval on OpenCode (depends on item 9; running evals is out of scope), and no build, lint or typecheck per the owner's rule for tonight (cloud CI covers them).
