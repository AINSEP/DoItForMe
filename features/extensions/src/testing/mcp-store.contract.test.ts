import { test } from 'node:test';
import { createMemoryMcpStore, createSqliteMcpFixture, runExternalMcpStoreContractTests } from './index.ts';

void test('the memory external MCP store meets the store contract', () => {
  runExternalMcpStoreContractTests(() => ({ store: createMemoryMcpStore(), close: () => {} }));
});
void test('the SQLite external MCP store meets the store contract', () => {
  runExternalMcpStoreContractTests(createSqliteMcpFixture);
});
