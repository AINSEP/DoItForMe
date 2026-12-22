import { test } from 'node:test';
import { doesNotMatch, match } from 'node:assert/strict';
import { catalogStartupCopy } from './catalog.ts';

test('startup failures name the product, and only the error code keeps the short name', () => {
  for (const profileInUse of [true, false]) {
    const copy = catalogStartupCopy(profileInUse);
    match(copy, /Do It For Me/u);
    doesNotMatch(copy.replace(/\[DIFM_[A-Z_]+\]/u, ''), /DIFM/u);
  }
});
