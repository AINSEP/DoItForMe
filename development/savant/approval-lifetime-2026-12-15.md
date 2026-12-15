# Approval lifetime unify (Savant 4.1) — 2026-12-15

Ran: nothing. This environment has no shell, so I could not run `pnpm run check:quick`, gates or tests. Cloud CI must run them.

Changed: one `approvalLifetimeMs` (90 s) in `packages/contracts/src/chat-approval.ts`, used by the AG-UI interrupt, the MCP-UI exchange and abort signal, the command approval queue, the Chrome tab share approval, external MCP confirmation, action-mode consent and login approvals.

Test: extended the AG-UI interrupt test in `apps/desktop/src/main/chat-ipc.test.ts` to assert the card's `expiresAtMs` equals `Date.now() + approvalLifetimeMs`, the same lifetime the command queue uses.

Root + layer: duplicated numeric literals with no shared contract value; fixed in the contracts package (app layer).
