# DIFM swaps: goals → @jini-ai/core/goals, canvas views → @jini-ai/canvas (Codex Cloud)

`main` already has the @jini-ai bump (core 0.7.28, canvas 0.7.12 in apps/desktop). Read the new exports from the installed `.d.ts` files. Read `development/codex-jobs/cloud-1218/_rules.md` first. If a Jini piece doesn't fit, stop on that swap and report the exact gap: package and export, missing behaviour, and the DIFM file:line that needs it. Delete the hand-rolled copy in the same commit as its swap.

## Swap 1: goals → `@jini-ai/core/goals`
DIFM source: `features/tasks/src/adapters/goals`, `apps/desktop/src/main/composition/bridges/goals.ts` and `features/tasks/src/tools/goals.ts` (about 712 lines). Keep in DIFM: the mapping to DIFM's goal and check contracts, SQLite state and run settlement, and the scoped chat follow-up link. Replace the four app-side stand-ins for missing Jini primitives (see the goals stand-ins described in the code comments) with the Jini versions.

## Swap 2: canvas views → `@jini-ai/canvas` (`./views`, `./views/core`)
DIFM source: `apps/desktop/src/renderer/views/{CanvasEditor.tsx,ViewCanvas.tsx,rebase-canvas.ts,canvas-draft.ts}` (about 587 lines). Keep in DIFM: the host page store, widgets, translations, agent bindings and revision migration. Compare draft behaviour before and after, and keep DIFM's current draft and rebase behaviour.

