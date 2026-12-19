# Approval lifetime unify (Savant 4.1) — 2026-12-15

Follow-up 2026-12-16: reviewer fixes on PR #62.

Ran (cloud CI runner, Node 24): the touched test files only.
- `features/extensions/src/adapters/external-mcp-confirmation.test.ts` (new): 2 pass.
- `features/chat/src/adapters/chat-owner-plan.test.ts` and `chat-choice.test.ts` (PR #61's tests, now in this branch): 12 pass.
- `tsc -p features/chat/tsconfig.json --noEmit` and `tsc -p features/extensions/tsconfig.json --noEmit`: pass, after building the workspace dependencies they import.

Changed:
- `features/extensions/src/adapters/external-mcp-confirmation.ts`: the chat proposal and relay now receive the parent request signal; the 90 s deadline only bounds the native dialog. An expired card can still offer Run again (5 min retry), and the result is checked against the parent signal instead of the card deadline.
- Reconciled `features/chat/src/adapters/chat-approval-cards.ts` with PR #61 (pending state keyed by conversation). The line 302 conflict keeps `approvalLifetimeMs` and passes `t` to `choiceNotice`. PR #61's other files came along: `chat-choice.test.ts`, `chat-owner-plan.test.ts`, `chat-session.ts`, `chat-commands.ts`.

Earlier work: one `approvalLifetimeMs` (90 s) in `packages/contracts/src/chat-approval.ts`, used by the AG-UI interrupt, the MCP-UI exchange and abort signal, the command approval queue, the Chrome tab share approval, external MCP confirmation, action-mode consent and login approvals.

Root + layer: the card deadline and the parent action lifetime were the same AbortSignal, so card expiry closed the retry path; fixed in the extensions adapter (app layer) by keeping the deadline only on the native fallback. The chat-approval-cards conflict came from two drafts editing the same `choose` block; resolved by keeping both changes.
