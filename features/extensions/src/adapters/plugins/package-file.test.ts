import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPackageFile } from './package-file.ts';
import type { PluginRecord } from './registry.ts';

void test('a refused package read carries the fixed code the incident history keeps', async () => {
  const record = { files: [], root: '' } as unknown as PluginRecord;
  await assert.rejects(readPackageFile({ record, file: 'plugin.json' }), { code: 'DIFM_PLUGIN_FILE' });
});
