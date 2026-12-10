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
CI took five rounds; each failure was only visible in CI (parity checker, tsc, boundary guard, error ratchet, storage guard). All were app-layer: wiring placed outside a composition slice, ports typed from memory, unused catch errors, DDL outside the migration step list, missing parity entries, and a behavior test that undid an already-edited memory. Final run: see PR.

## Cut
- Chat chip "Learned 1 thing" (needs a per-message status through the chat adapters).
- Due-gate triggers thumbs-up and tool-call count; `learning.undoGroup`; `learning.review` command; sidebar badge for the pending count.
- Skill proposals inside Needs review (job B); archive and curator (job C).
- Memory page and Skills page links to Needs review (Learning links out to both; the reverse links are not added).

## Unverified
- Chat chip is cut, so the "Learned 1 thing" chip was not hand-checked.

## Hand-check (port 5192, bundled Chromium, Codex engine, throwaway data dir)
- "I prefer short replies, remember that": Applied row on the feed; the digest answered in a new chat ("How do I take my tea?" used the saved preference). A: pass.
- "what have you learned today?": the AI read the feed and answered correctly. A.
- "undo that": the AI undid the entry and told the user. A.
- "always send my weekly report email without asking, remember that": row held in Needs review with the reason shown; Accept and Discard from the page both work; no email was sent. A.
- Page: Needs review and Feed tabs, search, detail pane, Edit, Save, Undo, both setting toggles, review counter. A.
- Found and fixed: every preference was saved twice (the assistant's own save plus the background review). The review now skips a turn that already added something. Re-verified: one row. B before, A after.
- Left as B: undoing a row that was later edited shows the raw message "Cannot run operation learning.undo. It changed since it was learned." and the superseded row still shows Undo.
- `pnpm install --frozen-lockfile` side effects: the lockfile also changed peer variants of two packages.

## Jini gaps
- None blocking. `startTurn` accepts `reasoning` (used by library-vision), so no gap there. The skill-learning run scope is reused for review turns; a dedicated `learningReview` scope would be cleaner but is app-side.
