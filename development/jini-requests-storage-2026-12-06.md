# Jini storage requests — R3a

## Synchronous transactions on a borrowed SQLite handle

The pinned `@jini-ai/db@0.7.6` exports asynchronous `withSqliteTransaction` from `@jini-ai/db/sqlite`. It requires a matching checked client and kernel, refuses an already-active foreign transaction, and nested work joins the root rather than opening a savepoint. The structural `SqliteSyncTransaction` type is not an implementation for Node's `DatabaseSync`.

Please consider an exported synchronous helper over a borrowed structural SQLite connection. It should return a synchronous callback's result, support immediate/deferred locks and real nested savepoints, leave the connection open, and preserve the primary error if SQLite has already rolled back or cleanup fails. DIFM uses one local helper until that seam exists. The three migrated stores already use the published Jini runner.

A synchronous versioned migration entry point would also help hosts that cannot await initialization. The current migration runner works for DIFM's asynchronous desktop and browser-host startup. No Jini change is required for R3a.
