import { test } from 'node:test';
import {
  createMemoryPdfSigningStore, createMemorySlideMarkups, createSqlitePdfSigningFixture, createSqliteSlideMarkupFixture,
  runPdfSigningStoreContractTests, runSlideMarkupsContractTests,
} from './persistence.js';

void test('the memory PDF signing store meets the signing contract', () => {
  runPdfSigningStoreContractTests(() => ({ storage: createMemoryPdfSigningStore() }));
});
void test('the SQLite PDF signing store meets the signing contract', () => {
  runPdfSigningStoreContractTests(createSqlitePdfSigningFixture);
});
void test('memory slide markups meet the markup contract', () => {
  runSlideMarkupsContractTests(() => ({ storage: createMemorySlideMarkups() }));
});
void test('SQLite slide markups meet the markup contract', () => {
  runSlideMarkupsContractTests(createSqliteSlideMarkupFixture);
});
