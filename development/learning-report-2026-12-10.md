# Learning job A report (2026-12-10)

Branch `opus/learning-a`. Plan: `development/self-learning-plan-2026-12-09.md` section 5, job A.

## Built
- `features/learning` (`@difm/learning`): core (policy, due gate, review model, review prompt), adapters (ledgered migration `0001_learning_ledger`, store, service, review runner) and tools (`learning.*` commands).
- Ledger tables `learning_events`, `learning_settings`, `learning_review_days`. Feed, Undo (compare-and-swap on the saved text), Edit, Accept/Discard.
- Memory policy: safe facts, preferences and instructions apply at once through `memory.propose` (max 3 per turn). Anything about sending, approvals, money, logins, contact details or sensitive ids waits in Needs review. The host decides risk; a model can only raise it.
- Commands (all agent-callable, parity entries, examples, behavior test): `learning.feed`, `learning.get`, `learning.undo`, `learning.edit`, `learning.decide` (approval card in chat), `learning.settings.get`, `learning.settings.set`. Also `memory.edit` is now agent-callable (closes DIFM-AI-MEMORY-MUTATE-EDIT).
- After-turn review: runs from `runs.onSettled` after the reply is saved, never blocks or fails the chat. Gate: remember cues, correction cues, every 8th successful turn. Daily cap (default 20, `learning.settings`), pause switch, one review at a time, drained on shutdown.
- Learning page (`#/learning`, Work group): Needs review and Feed tabs, search, thin rows, detail panel, Undo, Edit, Accept, Discard, settings (auto-apply, pause, reviews today), links to Memory and Skills. Spanish strings in `learningEs`.

## Review model (owner decision 1)
Same engine as the chat, never a direct API call (reuses `host.startTurn`, scope `skillLearning`, no external writes).
- claude: `haiku` (cheapest Claude tier).
- codex: no cheaper Codex model at the same tier, so the lever is effort: the selected model (preferring `gpt-6.2-sol`, else `gpt-6.1-sol`) with reasoning `low`.
- other engines: first model id ending `-low`, else the selected model. API-key-only engines are skipped.
- `learning.settings` fields `reviewModel` and `reviewReasoning` override; `dailyCap` default 20.

## Tests run (local, own files only)
- `apps/desktop/src/main/learning/learning-core.test.ts` 5 pass, `learning-service.test.ts` 15 pass (20 of 20).
- oxlint clean on every changed file.
- Not runnable on this Mac (unbuilt workspace dist): typecheck:quick output is dominated by missing built packages, nav-model and examples tests, the behavior suite. CI is the gate.
- Behavior test: `development/tool-coverage/behavior-e.test.mjs` covers all seven `learning.*` ids and `memory.edit`; the existing memory.propose test now uses a risky sentence for the candidate path.

## CI
See the PR; run ids are listed in the PR description.

## Cut
- Chat chip "Learned 1 thing" (needs a per-message status through the chat adapters).
- Due-gate triggers thumbs-up and tool-call count; `learning.undoGroup`; `learning.review` command; sidebar badge for the pending count.
- Skill proposals inside Needs review (job B); archive and curator (job C).
- Memory page and Skills page links to Needs review (Learning links out to both; the reverse links are not added).

## Unverified
- Hand-check in the running app (see PR body for status).
- `pnpm install --frozen-lockfile` side effects: the lockfile also changed peer variants of two packages.

## Jini gaps
- None blocking. `startTurn` accepts `reasoning` (used by library-vision), so no gap there. The skill-learning run scope is reused for review turns; a dedicated `learningReview` scope would be cleaner but is app-side.
