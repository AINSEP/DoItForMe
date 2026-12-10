# Jini requests: goals (2026-12-10)

1. A pure goal engine with ports (store, checks, notify, clock) so every Jini app can share done-or-not goals. DIFM built its own in `features/tasks/src/adapters/goals`.
2. A "run settled" hook on the chat turn and on agent runs, so apps do not patch their own `finally` blocks (DIFM added `turnSettled` to `executeChat` and `afterRun` to the task runner).
3. A typed "claim once" primitive for renderer-driven follow-up messages, so a chat window can claim a queued prompt and send it through the normal send path.
4. A sanctioned renderer change signal per feature. DIFM reused the tasks changed channel because a new IPC channel needs a consumer and a parity entry.
