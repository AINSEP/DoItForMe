# @difm/messaging

A host-owned channel for paired owner notifications and replies to exact pending approvals. The core accepts a channel adapter, vault, approval store, pairing store, clock, and entropy. It keeps the pairing challenge in memory for five minutes and stores the paired identity, cursor, and reply-to-review references in SQLite. Enable foreign keys so unpairing removes the pairing's reply references.

A channel adapter supplies verified private messages and cursor updates. The host owns the allowlist, outbox, quiet hours, and approval decision. The decision port atomically rechecks pending state, expiry, and action. An uncertain delivery outcome prevents the outbox from repeating a send that might have happened.

The desktop host binds adapters from bundled agent plugin manifests. The adapter receives the credential for its own operation through the scoped host vault. Its API and setup instructions live with the plugin.
