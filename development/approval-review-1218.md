# Approval review, December 18

## Card expiry

The desktop countdown came from DIFM. Desktop turns call the card adapter (`features/chat/src/adapters/chat-session.ts:113–115,195`). That adapter displays the earlier of the exchange and proposal deadlines (`chat-approval-cards.ts:218`). Both the default proposal and the exchange capped review at 90 seconds. The relay used a separate 120-second interrupt. The installed Codex bridge sets a 400-second tool deadline (`@jini-ai/agent-runtime/dist/defs/codex/home-config.js:83,105,119`).

Desktop review now uses the relay's two minutes so a person has another 30 seconds to read the details. Both clocks use `approvalLifetimeMs` in `packages/contracts/src/chat-approval.ts`. Shorter caller limits, cancellation, the retry window and permission scope stay in force.

Run again already requests fresh consent in a live turn (`chat-approval-cards.ts:140–176,261–265` and `chat-ag-ui-approvals.ts:47–58`). Goal preparation already refuses invalid extra attempts before approval and checks again at dispatch (`features/tasks/src/tools/goals.ts:59–66` and `features/tasks/src/adapters/goals/engine-life.ts:8–16,43–46`).

Chat passed package-scoped tsrs and Oxlint. Added deadline coverage for CI. No tests, builds or evals ran locally.

## Interrupted approval

A pending call could return HTTP 500 because the adapter only recognized final approval decisions. The tool can stop before the human review callback settles (`apps/desktop/src/main/commands/service.ts:74–80`). Jini sends the stop status to the host while returning a generic error to the caller (`@jini-ai/daemon/dist/http/delegated-tools.js:208–210`). The bridge recorded the incident but discarded that status. The activity adapter therefore lacked the signal to distinguish interruption from an unrelated failure.

Desktop now injects the observer at `apps/desktop/src/main/assistant-bridge.ts:14`. The bridge passes the delegated execution status, and the tool result observer covers the event-only path. Only a pending approval with an interruption and a matching internal error gets a new decision. Cancellation records abandonment and timeout records expiry. The HTTP 409 carries the decision. A late callback cannot overwrite it (`features/admin/src/adapters/command-activity.ts:111–115,129–135,205–218`). This path never grants or retries an action.

Admin and Chat passed package-scoped tsrs and Oxlint. Desktop passed package-scoped Oxlint. Desktop has no tsconfig.json for the permitted tsrs command. Added desktop regression cases for both signals, late callbacks, completed decisions and unrelated failures. No tests, builds or evals ran locally.
