import { test } from 'node:test';
import { createChatTurnFixture, runChatRunDeliveryContractTests, runPhoneRunPersistenceContractTests } from './contracts.js';
import { createMemoryPhoneRunStore, createSqlitePhoneRunFixture } from './phone-store.js';

void test('a chat turn meets the run delivery contract', () => {
  runChatRunDeliveryContractTests(createChatTurnFixture);
});
void test('the memory phone run store meets the persistence contract', () => {
  runPhoneRunPersistenceContractTests(() => ({ store: createMemoryPhoneRunStore() }));
});
void test('the SQLite phone run store meets the persistence contract', () => {
  runPhoneRunPersistenceContractTests(createSqlitePhoneRunFixture);
});
