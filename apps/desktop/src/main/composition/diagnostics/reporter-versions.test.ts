import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { makeReporter } from './reporter.ts';

test('an error report names the Jini version the workspace installs', () => {
  const { devDependencies } = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../../../package.json'), 'utf8'));
  let versions: unknown;
  makeReporter({ version: '1.2.3', persist: () => {}, ports: {
    reporter: ((config: { versions: unknown }) => { versions = config.versions; return {}; }) as never,
  } });
  assert.deepEqual(versions, { app: '1.2.3', jini: devDependencies['@jini-ai/core'] });
});
