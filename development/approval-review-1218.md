# Approval review, December 18

## Card expiry

The desktop countdown came from DIFM. Desktop turns call the card adapter (`features/chat/src/adapters/chat-session.ts:113–115,195`). That adapter displays the earlier of the exchange and proposal deadlines (`chat-approval-cards.ts:218`). Both the default proposal and the exchange capped review at 90 seconds. The relay used a separate 120-second interrupt. The installed Codex bridge sets a 400-second tool deadline (`@jini-ai/agent-runtime/dist/defs/codex/home-config.js:83,105,119`).

Desktop review now uses the relay's two minutes so a person has another 30 seconds to read the details. Both clocks use `chat-approval-timing.ts:2`. Shorter caller limits, cancellation, the retry window and permission scope stay in force.

Run again already requests fresh consent in a live turn (`chat-approval-cards.ts:140–176,261–265` and `chat-ag-ui-approvals.ts:47–58`). Goal preparation already refuses invalid extra attempts before approval and checks again at dispatch (`features/tasks/src/tools/goals.ts:59–66` and `features/tasks/src/adapters/goals/engine-life.ts:8–16,43–46`).

Chat passed package-scoped tsrs and Oxlint. Added deadline coverage for CI. No tests, builds or evals ran locally.
