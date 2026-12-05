# Job: ask-when-vague rule + hard AI tests

Cloud job. Branch `codex/hard-ai-tests` from `main`. When done, PUSH that branch and open a PR into `main` (do not push to `main`). Follow AGENTS.md. Gates: `npm run gates`. Do NOT run evals, journeys or test suites; the coordinator runs a few evals on the owner's Mac afterwards.

Owner (Dec 5): "if it's vague, the agent should ask to clarify... go through all the tools, make sure nothing's missing, all the pages. We're testing that the modules we have are used in a generic fashion, and that the AI agent can figure it out."

## 1. Behaviour rule (do first, own commit)
Add to the assistant's system guidance for main and dock chat, on every engine (see `apps/desktop/src/main/desktop-agent-turn-policy.ts`). Meaning:
"Look it up first with the app's read tools. If the choice is clear, or cheap to undo, just do it. If the answer would change the result, or the action is hard to reverse, ask one short question with concrete options, and change nothing until answered. Never ask for something you can look up."
Keep it short and generic: no page-, vendor- or test-specific wording. Background, scheduled and phone runs must not stall on a question: keep their current behaviour unless asking already works there. Existing approval cards stay as they are.

## 2. Coverage audit of every page and tool
Enumerate every page (including plugin pages) and every registry command from the code, not by hand. Produce `development/ai-tool-coverage.md`: per page, what a user can do, the command the AI uses for it, whether any eval asks for it. List gaps (user can, AI cannot), starting from section 3 of `development/ai-eval-gaps-2026-12-05.md`; verify each. Do not fix the gaps in this job; rank them.

## 3. Write the tests
Use `development/ai-eval-gaps-2026-12-05.md` (20 scenarios and harness changes H1-H6). Owner's changes to it:
- Hard and cross-page only. Add NO new single-feature tests.
- Write prompts like a real novice: vague, informal, some typos, "that thing", changing their mind midway. Never name commands or IDs. Do not teach the AI the app in the prompt.
- Tests must check generic ability: no hints that only work for one module.
- Add ask-or-act cases, graded both ways: failing to ask (guessed, changed the wrong item) and over-asking (asked what it could look up). The harness needs a scripted reply turn; check by state that nothing changed before the answer and that the end state is right after. Use the judge only for question quality.
- Add side chat <-> main chat switching mid-task and engine switching mid-task (H3), plus a voice/recording scenario with a fake transcription provider if feasible.
- Add scenarios for pages or tools the audit finds untested.
- Mark a small subset of about 8 cases (mix of ask-or-act and cross-page) that can be run with one `--case a,b,...` command; put the command in the report.
Keep the checks strict even where the app fails today. Keep `evals/lib/coverage.mjs` rules passing.

## Report
`development/hard-ai-tests-2026-12-05.md`: what was added, what could not be expressed, ranked tooling gaps, the subset command, gate results.
