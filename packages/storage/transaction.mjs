/** Run synchronous SQLite work, preserving the caller's lock or savepoint semantics. */
export function transaction(db, fn, mode = 'immediate') {
  const savepoint = mode === 'savepoint';
  db.exec(savepoint ? 'SAVEPOINT difm_transaction' : mode === 'deferred' ? 'BEGIN' : 'BEGIN IMMEDIATE');
  try {
    const result = fn();
    if (typeof result?.then === 'function') throw new TypeError('SQLite transaction work must be synchronous.');
    db.exec(savepoint ? 'RELEASE difm_transaction' : 'COMMIT');
    return result;
  } catch (error) {
    try {
      // SQLite may already have rolled back the whole transaction (for example, ON CONFLICT ROLLBACK).
      if ('isTransaction' in db ? db.isTransaction : db.inTransaction) db.exec(savepoint ? 'ROLLBACK TO difm_transaction; RELEASE difm_transaction' : 'ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'SQLite transaction and rollback failed.');
    }
    throw error;
  }
}
