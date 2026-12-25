import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, useEffect, useState } from 'react';
import type { Task, TasksBridge } from '@difm/contracts';
import { TaskDependencies } from '../react/board/TaskDependencies.tsx';
import { TaskResults } from '../react/board/TaskBoard.tsx';
import type { TaskUi } from '../react/ui.ts';

const fixture = (n: number): Task => ({
  id: n.toString(16).padStart(8, '0') + '-0000-4000-8000-000000000000', title: 'Same title', typeId: 'to-do', status: 'new',
  fields: {}, sourceUrl: null, reason: null, evidence: null, createdAt: '', updatedAt: '',
});

const t = (key: string) => key;
const ui = {
  useT: () => t, useFormats: () => ({ t, date: () => '', number: String, locale: 'en' }),
  usePluginText: () => t, pageEntity: () => ({}), pageTab: () => ({}), pluginTranslator: () => t,
  linkHref: () => '#task', PriorityIndicator: () => null, Glyph: () => <span />,
  IconButton: ({ label, ...props }: Parameters<TaskUi['IconButton']>[0]) =>
    <button type="button" aria-label={label} onClick={props.onClick} ref={props.ref} />,
  useTaskQuery: ({ read }: { read: () => Promise<Task[]> }) => {
    const [data, setData] = useState<Task[]>();
    useEffect(() => { void read().then(setData); }, [read]);
    return { data };
  },
} as unknown as TaskUi;

test('dependency choices exclude linked tasks before paging and identify matching titles', async (context) => {
  const { window } = new JSDOM('<main></main>');
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const host = window.document.querySelector('main')!;
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(host);
  context.after(async () => { await act(async () => root.unmount()); window.close(); });
  const rows = Array.from({ length: 32 }, (_, index) => fixture(index));
  const linked = rows.slice(1, 11);
  const calls: Parameters<TasksBridge['list']>[0][] = [];
  const bridge = { list: async (input: Parameters<TasksBridge['list']>[0]) => {
    calls.push(input);
    const { excludeIds, offset = 0, limit = 100 } = input ?? {};
    return rows.filter(({ id }) => !excludeIds?.includes(id)).slice(offset, offset + limit);
  } } as TasksBridge;
  const changes: string[][] = [];
  await act(async () => root.render(<TaskDependencies ui={ui} bridge={bridge} taskId={rows[0]!.id} value={linked} onChange={(next) => { changes.push(next.map(({ id }) => id)); }} />));
  const add = () => host.querySelector<HTMLButtonElement>('[aria-label="Add prerequisite"]')!;
  await act(async () => add().click());
  assert.deepEqual(calls[0]?.excludeIds, rows.slice(0, 11).map(({ id }) => id));
  const options = () => [...host.querySelectorAll('.difm-task-dependency-options button')];
  assert.equal(options().length, 20);
  assert.notEqual(options()[0]?.textContent, options()[1]?.textContent);
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Next page"]')!.click());
  assert.equal(calls.at(-1)?.offset, 20);
  assert.equal(options().length, 1);
  assert.equal(options()[0]?.textContent, 'Same titleTo-do');
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Previous page"]')!.click());
  assert.equal(calls.at(-1)?.offset, 0);
  assert.equal(options().length, 20);
  await act(async () => host.querySelector('input')!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(options().length, 0);
  assert.equal(window.document.activeElement, add());
  await act(async () => add().click());
  await act(async () => window.document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true })));
  assert.equal(options().length, 0);
  await act(async () => add().click());
  await act(async () => (options()[0] as HTMLButtonElement).click());
  assert.equal(options().length, 0);
  assert.deepEqual(changes, [[...linked, rows[11]!].map(({ id }) => id)]);
  const task = { ...rows[0]!, waitsFor: [rows[1]!] };
  for (const board of [false, true]) {
    await act(async () => root.render(<TaskResults ui={ui} board={board} inbox={false} rows={[task]} status="" types={[]}
      type={undefined} onSelect={() => {}} />));
    const button = host.querySelector('[aria-label="Same title · Waiting for prerequisites"]');
    assert.ok(button?.querySelector('.difm-task-waiting-icon'));
  }
});
