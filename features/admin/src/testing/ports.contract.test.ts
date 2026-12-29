import { test } from 'node:test';
import { createMemoryBackups, createSqliteBackupFixture, runBackupPortContractTests } from './backups.ts';
import { createMemoryRecords, createSqliteRecordsFixture, runRecordsPortContractTests } from './records.ts';

void test('memory records meet the records port contract', () => {
  runRecordsPortContractTests(() => ({ records: createMemoryRecords() }));
});
void test('SQLite records meet the records port contract', () => {
  runRecordsPortContractTests(createSqliteRecordsFixture);
});
void test('memory backups meet the backup port contract', async () => {
  await runBackupPortContractTests(() => ({ backups: createMemoryBackups() }));
});
void test('filesystem backups meet the backup port contract', async () => {
  await runBackupPortContractTests(createSqliteBackupFixture);
});
