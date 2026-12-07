# Job: bring the Stickies branch (PR #11) up to date with main

Branch `codex/tasks-page-stickies` (PR #11, "Add Stickies to the Tasks page") is 53 commits behind main.

## Do
1. Merge `main` into this branch.
2. Resolve the three conflicts by keeping BOTH sides' intent: main's newer behaviour plus the Stickies additions.
   - `apps/desktop/src/main/commands/edits.ts`
   - `apps/desktop/src/main/desktop-chat-main.ts`
   - `apps/desktop/src/main/library/tools.ts`
3. Re-check every auto-merged file the branch touches for semantic breakage:
   - `local-services.ts`, `command-gate` contracts, `notes/ipc.ts`, `tasks/service.ts`, `TasksPage.tsx`;
   - the parity JSON and its checker;
   - R0a's skill and file policy, and the external-link policy. Stickies must use the shared HTTP(S) link policy if it opens links.
4. Confirm the iron rule: every Stickies control has a registry command plus a parity entry.

## Rules
- Use `node --check` only. No gates, lint, typecheck, build or tests on the Mac.
- Never use port 5176 or the owner's userData.
- Commit the merge with explicit `git add`. Don't push.
- Add a short note on the resolutions to `development/stickies-2026-12-06.md`.
