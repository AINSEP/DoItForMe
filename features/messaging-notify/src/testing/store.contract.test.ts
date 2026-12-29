import { test } from 'node:test';
import { createMemoryMessagingStore, createSqliteMessagingFixture, runMessagingStoreContractTests } from './messaging.ts';
import { createMemoryNotificationReads, runNotificationReadContractTests } from './notifications.ts';

void test('the memory messaging store meets the store contract', () => {
  runMessagingStoreContractTests(() => ({ store: createMemoryMessagingStore() }));
});
void test('the SQLite messaging store meets the store contract', () => {
  runMessagingStoreContractTests(createSqliteMessagingFixture);
});
// The SQLite reads need the desktop's database kernel, so apps/desktop runs them.
void test('memory notification reads meet the read contract', () => {
  runNotificationReadContractTests(() => ({ store: createMemoryNotificationReads() }));
});
