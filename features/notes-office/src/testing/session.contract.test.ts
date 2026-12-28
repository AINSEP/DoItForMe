import { test } from 'node:test';
import { createOfficeSession } from '../core/session.js';
import { runOfficeSessionContractTests } from './contracts.js';

void test('the office session meets the session contract', async () => {
  await runOfficeSessionContractTests(createOfficeSession);
});
