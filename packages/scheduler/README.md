# @difm/scheduler

Durable, local schedules for typed model-free and agent jobs. Import the scheduler and public types from `@difm/scheduler`. The optional `@difm/scheduler/sqlite` adapter borrows a migrated SQLite handle. The host owns the handle, single-instance admission, job registry, clock, timers, and shutdown.

Each occurrence is claimed and advanced in one transaction. At launch, a schedule can run one overdue occurrence or log a skip. Pausing clears the pending occurrence and resuming calculates a fresh one. A run already in progress may finish after a pause. Deletion aborts an active run and retains history. Starting a new host marks abandoned claims interrupted. Four workers share the queue, with at most one active runner per schedule.

Presets generate five-field cron expressions and use the same timezone rules as advanced expressions. Fixed-time runs move to the first valid instant after a spring gap and fire once during a fall fold. Interval patterns skip the gap and can fire in both instances of a repeated hour. Day-of-month and day-of-week use cron OR semantics when both restrict the date. [Croner pattern reference](https://croner.56k.guru/usage/pattern/)

Runners must obey the abort signal and check before each side effect. Reserve known usage before dispatch. Engines that only report usage during or after execution cannot guarantee a pre-dispatch spend cap. The included retention policy assumes its chat port filters pinned and active chats atomically. It measures occupied SQLite pages, deletes up to 25 eligible chats per run, and records what it attempts and removes.

## Moving to Jini

The SQLite adapter uses the host's Node `DatabaseSync` handle for prepared statements and transactions. To publish in Jini, adopt its storage kernel for transactions and its migration ledger, define a host lease for multi-process deployments, and wire registered handler input validators and redaction at the host boundary. The published daemon routine store models a run around project, conversation, and agent identifiers. A generalized routine store or a typed job outcome port would let the daemon reuse this scheduler. Desktop retention SQL, prompt execution, and URL watch storage stay in application adapters. Feed parsing stays in agent plugins.

The stress tests live in `test/cron.test.mjs` and `test/scheduler.test.mjs`. After building the workspace, the owner can run them with `node --test packages/scheduler/test/*.test.mjs` from the repository root.
