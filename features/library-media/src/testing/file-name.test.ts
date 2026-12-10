import assert from 'node:assert/strict';
import test from 'node:test';
import { keepExtension, splitFileName } from '../core/file-name.js';

test('splitFileName separates a short trailing extension', () => {
  assert.deepEqual(splitFileName('Screenshot 2026-12-04 at 11.59.51 AM.png'), { base: 'Screenshot 2026-12-04 at 11.59.51 AM', extension: '.png' });
  assert.deepEqual(splitFileName('notes'), { base: 'notes', extension: '' });
  assert.deepEqual(splitFileName('.env'), { base: '.env', extension: '' });
});

test('keepExtension appends the original extension only when it is missing', () => {
  assert.equal(keepExtension('photo.PNG', 'Beach day'), 'Beach day.PNG');
  assert.equal(keepExtension('photo.png', 'Beach day.png'), 'Beach day.png');
  assert.equal(keepExtension('photo.png', ' Beach day.PNG '), 'Beach day.PNG');
  assert.equal(keepExtension('Quarterly plan', 'Plan v2'), 'Plan v2');
  assert.equal(keepExtension('photo.png', '   '), '');
});
