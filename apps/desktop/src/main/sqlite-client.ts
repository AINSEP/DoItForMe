import { transaction } from '@difm/storage/transaction';
import { backup, type DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import type { SqliteClient, SqliteStatement } from '@jini-ai/core/contracts/storage';
import { nativeDatabase } from './desktop-database.ts';

function bindings({ values }: { values: unknown[] }) {
  const parameters = values.length === 1 && Array.isArray(values[0]) ? values[0] : values;
  return parameters as SQLInputValue[];
}

function adaptStatement({ statement }: { statement: StatementSync }): SqliteStatement {
  return {
    reader: statement.columns().length > 0,
    all: (...values) => statement.all(...bindings({ values })),
    run: (...values) => statement.run(...bindings({ values })),
    iterate: (...values) => statement.iterate(...bindings({ values })),
  };
}

export function sqliteClient({ db, file }: { db: DatabaseSync; file: string }): SqliteClient {
  return {
    memory: file === ':memory:',
    name: file,
    get inTransaction() { return db.isTransaction; },
    exec: (source) => db.exec(source),
    prepare: (source) => adaptStatement({ statement: db.prepare(source) }),
    pragma: (source) => db.prepare(`PRAGMA ${source}`).all(),
    backup: (destination) => backup(nativeDatabase(db), destination),
    close: () => db.close(),
  };
}

export function sqliteTransaction({ db, work }: { db: DatabaseSync; work: () => void }) {
  transaction(db, work);
}
