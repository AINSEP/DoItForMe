# Owed to the owner, part A: Dashboard done, approval cards, no-delete test, Codex default (branch codex/owed-ux)

Start from `codex/owed-ux`, cut from `codex/refactor` at `f2b33165`. Source: `development/owner-request-audit-final-2026-12-08.md`, "Still owed".

1. **#115 Dashboard "Mark done":** each task row on the Dashboard gets an icon button with a translated tooltip that completes the task. The AI does the same thing through a typed registry command, with a parity entry in `development/parity/route-tool-parity.json`. Today `features/admin/src/react/Dashboard.tsx:33–51` only opens the task, and `markRead` applies to notifications only. Undo restores the task.
2. **#143 Approval-card redesign:** solid yellow and black, with no grey. Batch approvals offer up to 4 options, with the recommended one first and the last a free-text "Other". It must work in the main chat and the dock. The AI answers cards through the existing approval command. Start from Jini CSS variables, never hand-rolled tokens (read the Jini ui-ux-design SKILL.md).
3. **#146 No-delete-without-permission:** deterministic tests with dummy files. A computer-use or file delete without approval must leave every file in place. A declined approval deletes nothing, and an approved one deletes only the named file.
4. **#55 Codex engine default:** the in-app Codex engine defaults to model `gpt-6.2-sol`, reasoning effort high (the owner chose this on Dec 8). The user can still change it in Settings, and the AI can change it through a command. Test the default and the override.

Report: `development/owed-ux-report-2026-12-08.md`. Include before and after screenshots from the browser-mode hand-check, using Playwright's bundled Chromium only.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=f2b33165 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/owed-ux. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
