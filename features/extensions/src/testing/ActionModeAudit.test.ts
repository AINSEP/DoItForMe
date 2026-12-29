import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ActionAudit } from '@difm/contracts';
import type { ExtensionUi } from '../react/ui.ts';

const runId = '33333333-3333-4333-8333-333333333333';
const pluginId = '44444444-4444-4444-8444-444444444444';
const ui = { useI18n: () => ({ t: (key: string) => key, locale: 'en' }), readBridge: () => undefined } as unknown as ExtensionUi;
const entry = { at: 0, runId, mode: 'plugin', target: pluginId, operation: 'tab.click', outcome: 'completed' } as const;

test('the action mode table shows names a person knows and keeps full ids in tooltips', async () => {
  const { ActionModeAudit } = await import('../react/action-modes/ActionModeViews.tsx');
  const entries: ActionAudit[] = [
    { ...entry, targetName: 'Calendar helper', runDisplay: { title: 'Morning chat', href: '#/chat?conversation=c1&message=m1' } },
    { ...entry, operation: 'files.trash', operationLabel: 'Move a file to Trash.' },
    { ...entry, operation: 'vendor.unlisted', runDisplay: { title: 'Sort the inbox' } },
  ];
  const useActionDataHook = (() => ({ value: { entries, runs: [] }, failed: false, setValue() {}, retry() {} })) as never;
  const { document } = new JSDOM(renderToStaticMarkup(React.createElement(ActionModeAudit, { ui, useActionDataHook }))).window;
  const cells = [...document.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')]);
  const shown = (index: number) => [2, 3, 5].map((column) => cells[index]![column]!.textContent);
  assert.deepEqual(shown(0), ['Calendar helper', 'Click page element', 'Morning chat']);
  assert.deepEqual(shown(1), ['Unknown target', 'Move a file to Trash.', 'Run']);
  assert.deepEqual(shown(2), ['Unknown target', 'Unknown operation', 'Sort the inbox']);
  assert.equal(cells[0]![5]!.querySelector('a')?.getAttribute('href'), '#/chat?conversation=c1&message=m1');
  assert.equal(cells[2]![5]!.querySelector('a'), null);
  assert.deepEqual([2, 3, 5].map((column) => cells[2]![column]!.title), [pluginId, 'vendor.unlisted', runId]);
  for (const id of [runId, pluginId, 'tab.click', 'files.trash', 'vendor.unlisted']) {
    assert.ok(!document.body.textContent.includes(id), id + ' is visible');
  }
});
