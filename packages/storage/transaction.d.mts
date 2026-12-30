type TransactionDatabase = { exec(sql: string): unknown } &
  ({ readonly isTransaction: boolean } | { readonly inTransaction: boolean });

/** A synchronous SQLite transaction. Nested work uses a savepoint. */
export function transaction<T>(db: TransactionDatabase, fn: () => T,
  mode?: 'immediate' | 'deferred' | 'savepoint'): T;
