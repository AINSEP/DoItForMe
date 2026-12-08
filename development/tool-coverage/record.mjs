import { join } from 'node:path';
import { after, test } from 'node:test';
import { captureFailure, publish } from './artifacts.mjs';

/** Register assertions as tests. A rejection anywhere in the test earns no credit. */
export function coverageTests(directory, getPage) {
  const passed = new Set();
  after(async () => {
    if (directory) await publish(join(directory, 'covered-tools.json'), [...passed].sort());
  });
  return (title, ids, verify) => test(title, async () => {
    try { await verify(); }
    catch (error) {
      await captureFailure(getPage?.(), directory, (ids[0] ?? 'behavior').replace(/[^\w.-]/gu, '_'));
      throw error;
    }
    for (const id of ids) passed.add(id);
  });
}
