import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { catalogScanFormFailure } from '../core/catalog.ts';
import { libraryError } from '../react/library-state.ts';

const invalid = z.strictObject({ page: z.number() }).safeParse({ page: 'one' }).error!;

test('Library and scan errors keep their own words', () => {
  const own = 'Choose an image up to 20 MB.';
  const bridged = new Error(`Error invoking remote method 'difm:library': Error: [DIFM_INPUT] Cannot run operation library.scan. ${own}`);
  assert.equal(libraryError({ error: bridged }), own);
  assert.equal(catalogScanFormFailure(bridged), own);
});

test('Library and scan errors never show raw exceptions', (context) => {
  context.mock.method(console, 'warn', () => {});
  assert.equal(libraryError({ error: invalid }), 'The Library operation could not finish.');
  assert.equal(catalogScanFormFailure(invalid), 'Check the scan settings and try again.');
});
