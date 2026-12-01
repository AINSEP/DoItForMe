# @difm/library

A local catalog of files, with many-to-many links to tasks, chats, and plugins.
Each import gets a stable item ID. Items with identical content share one
SHA-256 blob on disk. Removing an item removes its links and releases the blob
once the last item using it is gone.

The universal entry exports the library service, types, and ports. The
`/sqlite` adapter uses an injected Jini `SqliteClient` and initializes
`library_items` and `library_links` in the caller's existing database. Enable
SQLite foreign keys on that connection. The `/node` entry supplies streaming
file ingestion, recovery, optional Sharp thumbnails, and optional FFmpeg and
ffprobe video previews. Originals are read-only after publication. Recovery
clears unreferenced blobs and interrupted imports before the host allows writes.
Use one writer service per library directory.

To move this package to Jini, publish the three entry points as
`@jini-ai/library`. Keep the host's database, private directory, access policy,
and task/chat/plugin validation outside the package. The disk adapter can back
a future artifact-store adapter when the host has run-scoped artifact
resolvers. The source is modeled on Jini's universal artifacts port and
Node-specific media adapters.
