# @difm/messaging

A host-owned channel for paired owner notifications and replies to exact pending approvals.
The core accepts a channel, a vault port, an approval port, a storage port, a clock, and entropy.
It keeps a five-minute pairing code in memory and stores the paired identity, update cursor, and
reply-to-review references in `messaging_*` tables on the host's SQLite connection. Enable
SQLite foreign keys so unpairing removes that pairing's reply references.

Telegram is an adapter with injected fetch and timeouts. It supports a dedicated polling bot and
one private DM. A transport adapter should supply a message only for a verified private DM
from a human sender. Other events can still advance the cursor. The host supplies the encrypted credential and owns the outbox, timing, and
actual approval decision. The decision port must atomically recheck pending state, expiry and
the current action before recording a decision. Network failures at the send boundary can yield
an uncertain outcome so the outbox can avoid blindly repeating them.

## Move to Jini

Publish as `@jini-ai/messaging` with the existing core, SQLite, and Telegram subpaths. Register
the SQLite migration in the consuming host, supply the Jini vault, and connect an outbox,
a scoped approval store, and a background polling loop. Keep vendor API details in adapters
and host UI, secret storage composition and approval policy in the consumer.
