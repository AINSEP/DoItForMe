import { test } from 'node:test';
import { runRunnerStoreContractTests } from './contracts.ts';
import { createMemoryRunnerStore } from './memory.ts';
import { createSqliteRunnerStoreFixture } from './sqlite.ts';

void test('the memory runner store meets the runner contract', () => {
  runRunnerStoreContractTests(() => ({ store: createMemoryRunnerStore(), id: '00000000-0000-4000-8000-000000000001' }));
});
void test('the SQLite runner store meets the runner contract', () => {
  runRunnerStoreContractTests(createSqliteRunnerStoreFixture);
});
