# Notes

`@difm/notes` stores Markdown notes with titles, tags, typed outgoing links, backlinks, and ranked FTS5 search. A revision check protects edits and appends against stale writes. Index updates run with their note writes.

The host supplies ID generation, a clock, and storage. The SQLite adapter accepts a published Jini SQLite client and a synchronous transaction function. Apply `notesSchemaV1` to the host database with foreign keys and FTS5 enabled. The host resolves links to its own tasks and Library items.

To move to Jini, publish this as `@jini-ai/notes`, put the schema under the consuming host's migration runner, and wire the host's task and Library lookup. Jini's existing memory note store uses Markdown files and serves a separate purpose.

Sticky notes use nullable metadata on the same `notes` rows. Call `migrateStickies(db)` after creating the notes schema before opening the sticky adapter. Its visibility predicate should match the one used for normal notes so both respect the same Trash markers.
