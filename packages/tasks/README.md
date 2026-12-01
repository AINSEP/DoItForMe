# @difm/tasks

Runs an ordered task playbook with a fenced attempt and per-step versions. The host launches
the engine and supplies typed tools. Step results, draft evidence, and human decisions advance
the workflow. An engine exit by itself does not complete a step.

`createTaskRunner` takes a transactional store, a task workspace, a clock, IDs, a digest,
a redactor and a change observer. The `./sqlite` adapter uses an injected SQLite handle and an
additive migration on the host's task database. The workspace port participates in the same
transaction and owns task types, draft storage, status projection and evidence events.

A review covers the exact continuation action, task, step, playbook and draft contents. It
expires after 24 hours and is checked again when the continuation is dispatched. It grants
local continuation only. External reads may reserve a receipt before dispatch and record a
coarse outcome afterwards. The receipt stores an opaque target digest and no arguments or
results. Startup recovery marks unfinished attempts interrupted and open receipts unknown.

To lift into Jini, move the SQLite adapter and migration to Jini's database layer, keep
the workspace and engine launch injected, and supply a host-specific evidence and artifact
adapter. Wire the approval decision through authenticated host UI. An external write adapter
would need its own exact payload binding, atomic redemption/reservation, and an idempotency
or reconciliation contract at the destination.
