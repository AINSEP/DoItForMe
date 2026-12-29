# Assistant database access

`app.search` already exists on main. The assistant's SQL commands use the pinned package's read-only SQLite query and its tool registrations against the existing app database.

## Projection

| Table | Readable columns |
| --- | --- |
| `tasks` | `id`, `status`, `created_at`, `updated_at` |
| `task_dependencies` | `task_id`, `dependency_id` |

Task counts include stored rows, including tasks in Trash. The tool directs plain lookups to `app.search` and live task lists to `task.list`.

All other tables and columns are excluded. This includes `tasks.title`, `fields`, `source_url`, `reason`, `evidence`, `browser_access` and `type_id`. Credential material, tokens, keys, passwords, cookies, encrypted blobs, approval and audit records, settings, free-form payloads, SQLite metadata and views are outside the projection. New tables and columns require an explicit grant.

## Write and restore integration

Writable tables and columns are empty. The pinned package provides one approved DML statement per invocation, effect counts, a pre-write snapshot and a separate restore proposal. Restore requires a host-supplied `withDatabaseQuiesced` callback. The live database has independently opened handles and services retaining those handles. The existing workspace restore is staged for the next launch. The SQL restore entry refuses before requesting approval when the callback is absent.

The package also expects an owner-only card that can display the exact SQL, including literals. The normal app cards redact payload and detail strings, so they cannot guarantee this display. Exact grants on main are scoped to a chat thread. SQL write approvals are single-invocation and the schedule-grant work does not bind SQL. No write or restore command is registered in this change.

## Cloud verification

- `node --import tsx --test apps/desktop/src/main/search/database-search.test.ts` passed 25 tests on a disposable database. The checks cover the full projection, an allowed join, and refusals for excluded columns and tables, views, joins, subqueries, pragmas, schema tables and writes.
- `node --test development/tool-coverage/behavior-database-search.test.mjs` passed both SQL commands through the assistant command surface with a synthetic turn and fresh profile.
- A fixture query under the pinned desktop runtime succeeded with the package worker unpacked from an ASAR archive. A separate probe confirmed the write package refuses restore without the host lifecycle hook.

A signed desktop install and an authenticated assistant turn remain real-run checks.
