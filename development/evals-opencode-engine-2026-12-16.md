# Evals on OpenCode (2026-12-16)

- `evals/run.mjs`: `--engine opencode` is accepted. The duplicated usage block that came with opencode was removed again; the pre-existing usage comment stays verbatim because the why-comment guard compares exact normalized blocks against the trusted base, so deleting it fails gates with `why/lost-rationale`.
- `evals/run.mjs`: the AINSEP/demo browser-isolation guard now rejects every engine except Claude Code and Codex (OpenCode and Gemini included), naming the engine in the error.
- `evals/lib/drive.mjs`: `ENGINE_LABEL.opencode = 'OpenCode'`; the model still comes from `DIFM_EVAL_MODEL` (or `c.models[engine]`) as a regex on the Model menu.
- `evals/lib/scenarios.mjs`: `selectRuns` treats opencode like agy: it runs the Codex variant of a case and defaults `c.budget.opencode` to `c.budget.codex`. The existing agy comment stays verbatim (it is still true) so the guard keeps its rationale.
- `evals/lib/engine-switch.mjs`: the engineSwitch expectation plan accepts OpenCode as a starting engine (it still flips OpenCode → Claude → Codex) and rejects agy. `evals/lib/checks.mjs` uses it.
- Tests: `evals/lib/scenarios.test.mjs` covers opencode `selectRuns`; `evals/lib/engine-switch.test.mjs` covers the OpenCode start, the existing Claude handoff and the agy rejection.

Ran only the touched test files: `node --test evals/lib/scenarios.test.mjs` -> 9 pass; `node --test evals/lib/engine-switch.test.mjs` -> 3 pass.

`node scripts/lint-quick.mjs`, `node scripts/typecheck-quick.mjs` (no changed TypeScript files) and `node development/scripts/check-guards.mjs --changed` passed, and a direct `scanWhy` over the changed files reported zero `why/lost-rationale` findings.

Not run: a real eval on OpenCode, and the full gates/build (this runner has Node 22; the repo expects Node 24).
