// Register the same contract against both factories. This does not belong to the production gate.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { createSqliteLibraryRepository } from '../adapters/sqlite.js';
import { createMemoryLibraryRepository } from './memory.js';
import { runLibraryRepositoryContractTests } from './repository-contract.js';

runLibraryRepositoryContractTests(() => ({ repository: createMemoryLibraryRepository(), cleanup: () => {} }));
runLibraryRepositoryContractTests(() => {
  const database = new DatabaseSync(':memory:');
  const repository = createSqliteLibraryRepository({ db: {
    get inTransaction() { return database.isTransaction; },
    exec: (sql) => database.exec(sql),
    prepare: (sql) => {
      const statement = database.prepare(sql);
      return {
        reader: statement.columns().length > 0,
        all: (...values) => statement.all(...values as SQLInputValue[]),
        run: (...values) => statement.run(...values as SQLInputValue[]),
        iterate: (...values) => statement.iterate(...values as SQLInputValue[]),
      };
    },
  } });
  return { repository, cleanup: () => database.close() };
});
