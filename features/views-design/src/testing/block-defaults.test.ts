import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultProps } from '../react/views/ViewEditor.tsx';
import { viewCatalog } from '@difm/contracts';

// The editor refuses a new block whose starting values do not pass the block's own rules.
test('an Image block can be added before an image is chosen', () => {
  const parsed = viewCatalog.Image.safeParse(defaultProps('Image', (key) => key));
  assert.equal(parsed.success, true);
});
