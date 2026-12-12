import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packageSetupText } from '../react/package-setup.ts';

test('list and inspector show every registry instruction and only its translated labels', () => {
  const setup = [{ instruction: 'Key', label: 'Search' }, { instruction: 'Sign in', label: 'Account' }, { instruction: 'Key', label: 'Code' }];
  const t = (text: string) => 'translated-' + text;
  const label = (text: string) => 'plugin-' + text;
  const plugin = { setup, description: 'synthetic-private-value' };
  assert.equal(packageSetupText(plugin, t, label), 'translated-Needs setup · translated-Key (plugin-Search, plugin-Code) · translated-Sign in (plugin-Account)');
  assert.equal(packageSetupText({ setup: [] }, t, label), undefined);
});
