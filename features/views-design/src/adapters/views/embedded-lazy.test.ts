import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import { readDocument } from './embedded-documents.ts';
import { exportDocument } from './embedded-exports.ts';

const require = createRequire(import.meta.url);
const loaded = () => Object.keys(require.cache).some((file) => /node_modules[\\/](?:jsdom|css-tree)[\\/]/u.test(file));

it('loads jsdom on the first document operation, not on import', async () => {
  assert.equal(loaded(), false);
  await exportDocument('<p>Hello</p>', 'Title', 'md', async () => undefined);
  assert.equal(loaded(), false);
  assert.deepEqual(readDocument({ kind: 'Document', html: '<h1>Plan</h1>' }).sections, [{ section: 1, heading: 'Plan', level: 1 }]);
  assert.equal(loaded(), true);
});
