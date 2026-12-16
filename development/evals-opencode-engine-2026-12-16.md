# Evals on OpenCode (2026-12-16)

- `evals/run.mjs`: `--engine opencode` is accepted (message and usage comments updated).
- `evals/lib/drive.mjs`: `ENGINE_LABEL.opencode = 'OpenCode'`; the model still comes from `DIFM_EVAL_MODEL` (or `c.models[engine]`) as a regex on the Model menu.
- `evals/lib/scenarios.mjs`: `selectRuns` treats opencode like agy: it runs the Codex variant of a case and defaults `c.budget.opencode` to `c.budget.codex`.
- `evals/lib/scenarios.test.mjs`: new opencode `selectRuns` case (Codex variant ids, Codex budget, claude-only cases skipped).

Ran only the touched test file: `node --test evals/lib/scenarios.test.mjs` -> 9 tests, 9 pass.

Not run: a real eval on OpenCode (depends on item 9; running evals is out of scope), and no build, lint or typecheck per the owner's rule for tonight (cloud CI covers them).
