import { test } from 'node:test';
import { memoryPageEffects, runPageEffectRepositoryContractTests, sqlitePageEffects } from './page-effects.ts';

void test('the memory page effect repository meets the repository contract', async () => {
  await runPageEffectRepositoryContractTests(memoryPageEffects);
});
void test('the SQLite page effect repository meets the repository contract', async () => {
  await runPageEffectRepositoryContractTests(() => sqlitePageEffects());
});
