# Assistant database access

The assistant's SQL commands use the pinned package's SQLite reader and tool registrations against the existing workspace and chat databases. Both commands accept an optional `database` of `app` or `chats`. The default is `app`. One SELECT uses one database, with joins available within that database. The read projection names each table and column explicitly, so schema additions require review.

The projection includes task titles, fields, type definitions, steps, events, artifact content and metadata, saved answers, notes, memories, calendar records, scheduled work, file and Library records, Office content, saved views and records, charts, and chat and phone-run content. Stored rows may include items in Trash. The tools direct plain lookups to the existing `app.search` command.

Credential, OAuth, signing-material, approval and audit stores are excluded. The package takes whole-column grants, so mixed columns remain excluded where they hold protected data. Examples include task source URLs that accept a password in the URL, integration configuration that carries OAuth settings or command arguments, notification payloads and IDs that contain approval IDs, and chat event payloads that contain approval card data. Ordinary user-authored fields such as task titles, notes, and saved answers remain readable. The package excludes generated columns, views, full-text indexes, and SQLite schema tables. The schedule browser setting is stored in the readable schedule input as well as in its generated column.

## Write and restore integration

There are no writable tables or columns. The pinned package provides one approved DML statement per invocation, effect counts, a pre-write snapshot, and a separate restore proposal. Restore requires the host's `withDatabaseQuiesced` callback. The live database has independently opened handles and services retaining those handles. The existing workspace restore is staged for the next launch. The SQL restore entry refuses before requesting approval when the callback is absent.

The package also expects an owner-only card that can display the exact SQL, including literals. The normal app cards redact payload and detail strings. Exact grants on main are scoped to a chat thread. SQL write approvals are single-invocation and the schedule-grant work does not bind SQL.

## Cloud verification

- `node --import tsx --test apps/desktop/src/main/search/database-search.test.ts` exercises title and field search, dependency joins, notes, chat messages, and each protected table or mixed column in disposable databases. It also tests new schema, views, joins, subqueries, pragmas, attachments, schema tables, and mutations.
- `node --test development/tool-coverage/behavior-database-search.test.mjs` exercises both SQL commands on the assistant command surface using a disposable profile.
- The initial ASAR fixture under the pinned desktop runtime verified the isolated reader. A separate probe confirmed the SQL writer refuses restore without the host lifecycle callback.

A signed desktop installation and an authenticated assistant turn remain real-run checks.
