import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, useEffect, useState } from 'react';
import * as React from 'react';
import type { AttemptState, ListedTaskType, TaskDetail, TasksBridge } from '@difm/contracts';
import type { TaskUi } from '../react/ui.ts';
import { TaskDetails } from '../react/board/TaskDetails.tsx';

const id = '11111111-1111-4111-8111-111111111111';
const date = '2026-12-19T00:00:00.000Z';
const detail: TaskDetail = {
  task: { id, typeId: 'to-do', title: 'Test task', status: 'new', fields: {}, sourceUrl: null,
    reason: null, evidence: null, createdAt: date, updatedAt: date },
  steps: [], artifacts: [], events: [],
};
const type: ListedTaskType = {
  id: 'to-do', pluginId: 'to-do', name: 'Task', plural: 'Tasks', fields: [], steps: [],
  statuses: {}, humanStatuses: [], artifacts: [], readOnlyExternalTools: false, rules: [],
  installed: true, enabled: false,
};

function testUi(deleted: string[], readDetail: () => TaskDetail): TaskUi {
  const translate = (key: string) => key;
  const ui = {
    useT: () => translate,
    usePluginText: () => translate,
    useFormats: () => ({ t: translate }),
    useTaskAction: () => ({ busy: false, error: '', run: ({ work }) => void work() }),
    useTaskQuery: ({ bridge, read }) => {
      const [data, setData] = useState<Awaited<ReturnType<typeof read>>>();
      useEffect(() => {
        const refresh = () => void read()?.then(setData);
        refresh();
        return bridge?.onChanged({ listener: refresh });
      }, [bridge, read]);
      return { data, previousData: data, error: '', refresh: () => undefined };
    },
    invoke: async (command: string, input: { id: string }) => {
      if (command === 'task.get') return readDetail();
      if (command === 'goal.get') return undefined;
      assert.equal(command, 'task.delete');
      deleted.push(input.id);
    },
    agentControl: () => ({}),
    pageEntity: () => ({}),
    RecordBacklinks: () => null,
    IconButton: ({ label, icon: _icon, ...props }) => <button type="button" {...props}>{label}</button>,
    ConfirmDialog: ({ open, confirmLabel, pending, onConfirm }) => open
      ? <div role="dialog"><button type="button" disabled={pending} onClick={onConfirm}>{confirmLabel}</button></div>
      : null,
  } satisfies Partial<Omit<TaskUi, 'useFormats' | 'invoke'>>;
  return ui as unknown as TaskUi;
}

async function mountTask(test: TestContext) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const { document } = window;
  const globals = { React, window, document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.body);
  test.after(async () => {
    await act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });

  const listeners = new Set<() => void>();
  const bridge = {
    onChanged: ({ listener }) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  } satisfies Pick<TasksBridge, 'onChanged'>;
  const deleted: string[] = [];
  let details = detail;
  const ui = testUi(deleted, () => details);
  await act(async () => root.render(<TaskDetails ui={ui} id={id} bridge={bridge as TasksBridge}
    types={[type]} onClose={() => undefined} />));
  const refresh = (state: AttemptState) => act(async () => {
    details = { ...detail, execution: {
      attempt: { id, attemptId: 'attempt', state, engine: 'codex', runId: null, revision: date, at: 0 },
      receipts: [], review: null,
    } };
    listeners.forEach((listener) => listener());
  });
  const trigger = () => [...document.querySelectorAll<HTMLButtonElement>('.difm-page-actions > button')]
    .find(({ textContent }) => textContent === 'Move to Trash');
  const confirmation = () => document.querySelector<HTMLButtonElement>('[role="dialog"] button');
  return { document, deleted, refresh, trigger, confirmation };
}

async function click(button: HTMLButtonElement | undefined | null) {
  assert.ok(button);
  assert.equal(button.disabled, false);
  await act(async () => button.click());
}

it('requires a fresh Trash confirmation after a task locks', async (test) => {
  const { document, deleted, refresh, trigger, confirmation } = await mountTask(test);
  await click(trigger());
  assert.equal(confirmation()?.disabled, false);

  for (const state of ['waiting', 'running'] as const) {
    await refresh(state);
    assert.equal(Boolean(confirmation()), false, `Trash confirmation must close when the task is ${state}`);
    assert.equal(trigger()?.disabled, true);
    assert.equal(document.querySelector('.difm-page-actions [role="status"]')?.textContent,
      'Wait for this task run to finish before moving the task to Trash.');
    assert.deepEqual(deleted, []);
  }

  await refresh('done');
  assert.equal(Boolean(confirmation()), false);
  assert.equal(document.querySelector('.difm-page-actions [role="status"]'), null);
  await click(trigger());
  await click(confirmation());
  assert.deepEqual(deleted, [id]);
});
