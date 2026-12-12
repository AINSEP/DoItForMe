type TransactionDatabase = { exec(sql: string): unknown } &
  ({ readonly isTransaction: boolean } | { readonly inTransaction: boolean });

/** A synchronous SQLite transaction. Request a savepoint when work may run inside an existing transaction. */
export function transaction<T>(db: TransactionDatabase, fn: () => T,
  mode?: 'immediate' | 'deferred' | 'savepoint'): T;

export function exclusiveTransaction<T>(db: TransactionDatabase & { readonly isTransaction: boolean }, work: () => T | Promise<T>): Promise<T>;
