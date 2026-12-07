import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { createSqliteNotesStorage } from '../adapters/sqlite.js';
import { notesSchemaV1 } from '../adapters/notes-migration.js';

export function createSqliteNoteFixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(notesSchemaV1);
  const storage = createSqliteNotesStorage({
    db: { prepare: (sql) => {
      const statement = db.prepare(sql);
      return {
        reader: statement.columns().length > 0,
        all: (...values) => statement.all(...values as SQLInputValue[]),
        run: (...values) => statement.run(...values as SQLInputValue[]),
        iterate: (...values) => statement.iterate(...values as SQLInputValue[]),
      };
    } },
    transaction: ({ work }) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        work();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  });
  return { storage, close: () => db.close() };
}
