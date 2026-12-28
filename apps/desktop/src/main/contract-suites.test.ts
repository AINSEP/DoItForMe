// The contract suites whose real adapters need desktop wiring.
import { test } from 'node:test';
import { createSqliteNotificationReadFixture, runNotificationReadContractTests } from '@difm/messaging-notify/testing';
import {
  memoryVaultCredentialFixture, memoryVaultLoginGrants, memoryVaultPluginStatus, runVaultCredentialUseContractTests,
  runVaultLoginGrantsContractTests, runVaultPluginStatusContractTests, sqliteVaultFixture,
} from '@difm/secrets-vault/testing';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { sqliteClient } from './sqlite-client.ts';

void test('SQLite notification reads meet the read contract', async () => {
  const fixture = await createSqliteNotificationReadFixture((db) => sqliteKernel({ source: sqliteClient({ db, file: ':memory:' }) }));
  runNotificationReadContractTests(() => fixture);
});
void test('the memory vault meets the credential use contract', async () => {
  await runVaultCredentialUseContractTests(memoryVaultCredentialFixture);
});
void test('the SQLite vault meets the credential use contract', async () => {
  await runVaultCredentialUseContractTests(() => sqliteVaultFixture(sqliteClient));
});
void test('memory login grants meet the grants contract', async () => {
  await runVaultLoginGrantsContractTests(() => ({ grants: memoryVaultLoginGrants(), close: () => {} }));
});
void test('SQLite login grants meet the grants contract', async () => {
  await runVaultLoginGrantsContractTests(() => sqliteVaultFixture(sqliteClient));
});
void test('the memory plugin status meets the status contract', async () => {
  await runVaultPluginStatusContractTests(memoryVaultPluginStatus);
});
