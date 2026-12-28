import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ActivityRow } from '@difm/contracts';
import type { AdminUi } from '../react/ports.ts';

const taskRun = '11111111-1111-4111-8111-111111111111';
const lostRun = '22222222-2222-4222-8222-222222222222';
const ui = { useFormats: () => ({ t: (key: string) => key, date: () => 'today', number: String }) } as unknown as AdminUi;
const row = { cursor: 1, at: '2026-01-01T00:00:00Z', runId: taskRun, principal: 'desktop-operator', agent: '', tool: 'library.search',
  source: 'command', risk: 'read', approval: 'not-required', outcome: 'completed', durationMs: 1, digest: 'abc' } as const;

test('the activity table shows names a person knows and keeps full ids in tooltips', async () => {
  const { ActivityTable } = await import('../react/ActivityTable.tsx');
  const rows: ActivityRow[] = [
    { ...row, operationLabel: 'Search the Library.', runDisplay: { title: 'Plan the launch', href: '#/tasks/t1' } },
    { ...row, cursor: 2, tool: 'integration.call', runId: lostRun },
    { ...row, cursor: 3, tool: 'mcp__server__unlisted', runId: lostRun, runDisplay: { href: '#/chat?conversation=c1&message=m1' } },
  ];
  const { document } = new JSDOM(renderToStaticMarkup(React.createElement(ActivityTable, { ui, rows, labels: {} }))).window;
  const cells = [...document.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')]);
  const shown = (index: number) => [cells[index]![1]!, cells[index]![3]!].map((cell) => cell.textContent);
  assert.deepEqual(shown(0), ['Search the Library.', '— · Plan the launch']);
  assert.deepEqual(shown(1), ['Call integration tool', '— · Run']);
  assert.deepEqual(shown(2), ['Unknown operation', '— · Run']);
  assert.equal(cells[0]![3]!.querySelector('a')?.getAttribute('href'), '#/tasks/t1');
  assert.equal(cells[2]![3]!.querySelector('a')?.getAttribute('href'), '#/chat?conversation=c1&message=m1');
  assert.equal(cells[1]![3]!.querySelector('a'), null);
  assert.deepEqual([cells[2]![1]!.title, cells[2]![3]!.title], ['mcp__server__unlisted', `— · ${lostRun}`]);
  for (const id of [taskRun, lostRun, 'library.search', 'integration.call', 'mcp__server__unlisted']) {
    assert.ok(!document.body.textContent.includes(id), id + ' is visible');
  }
});
