import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import * as React from 'react';
import type { AttemptState, ListedTaskType, TaskDetail, TasksBridge } from '@difm/contracts';
import { ConfirmDialog } from '@jini-ai/ui-kit/react';
import { TasksPage, type TaskUi } from '@difm/tasks/react';
import { useTaskAction, useTaskQuery } from './shared/task-query.ts';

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

function testUi(deleted: string[], readDetail: () => TaskDetail, goal?: null): TaskUi {
  const nothing = () => <></>;
  const translate = (key: string) => key;
  const ui = {
    useT: () => translate,
    usePluginText: () => translate,
    useFormats: () => ({ t: translate, locale: 'en', number: String, date: String }),
    useTaskAction,
    useTaskQuery,
    usePageHash: () => `#/tasks?task=${id}`,
    useNotificationParameter: () => undefined,
    invoke: async (command: string, input: { id: string }) => {
      if (command === 'task.get') return readDetail();
      if (command === 'goal.get') return goal;
      if (command === 'task.open') return { href: '#/tasks' };
      assert.equal(command, 'task.delete');
      deleted.push(input.id);
    },
    agentControl: () => ({}),
    pageEntity: () => ({}),
    RecordBacklinks: () => null,
    IconButton: ({ label, icon: _icon, ...props }) => <button type="button" {...props}>{label}</button>,
    ConfirmDialog,
    Glyph: nothing,
    TaskFieldValue: ({ value }) => value,
    TaskArtifactContent: nothing,
    Disclosure: ({ children, defaultOpen }) => <details open={defaultOpen}>{children}</details>,
    WorkspaceDialog: ({ title, children }) => <dialog open aria-label={title}>{children}</dialog>,
    DialogForm: ({ children }) => <form>{children}</form>,
    PriorityField: nothing,
    DatePicker: nothing,
    useI18n: () => ({ t: translate, locale: 'en' as const, setLocale: () => {} }),
    pluginTranslator: () => translate,
  } satisfies Partial<Omit<TaskUi, 'invoke'>> & {
    invoke: (command: string, input: { id: string }) => Promise<unknown>;
  };
  return ui as unknown as TaskUi;
}

async function mountTask(test: TestContext, goal?: null, shownType = type, shown = detail) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement,
    Element: window.Element, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.body);
  test.after(async () => {
    await act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });

  const listeners = new Set<() => void>();
  const bridge: Pick<TasksBridge, 'list' | 'onChanged'> = {
    list: async () => [],
    onChanged: ({ listener }) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
  const deleted: string[] = [];
  let details = shown;
  const ui = testUi(deleted, () => details, goal);
  await act(async () => root.render(<TasksPage ui={ui} bridge={bridge as TasksBridge} types={[shownType]} inbox={false} typeId={undefined} />));
  const refresh = (state: AttemptState) => act(async () => {
    details = { ...shown, execution: {
      attempt: { id, attemptId: 'attempt', state, engine: 'codex', runId: null, revision: date, at: 0 },
      receipts: [], review: null,
    } };
    listeners.forEach((listener) => listener());
  });
  const trigger = () => [...document.querySelectorAll<HTMLButtonElement>('.difm-page-actions > button')]
    .find(({ textContent }) => textContent === 'Move to Trash');
  const confirmation = () => [...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')]
    .find(({ textContent }) => textContent === 'Move to Trash');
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

it('keeps the set-a-goal flag with the other page actions', async (test) => {
  const { document } = await mountTask(test, null);
  const actions = [...document.querySelectorAll('.difm-page-actions > button')].map(({ textContent }) => textContent);
  assert.deepEqual(actions, ['Set a goal', 'Edit task', 'Move to Trash']);
});

it('uses the whole page for an empty to-do, with a way in to write its notes', async (test) => {
  const notes: ListedTaskType = { ...type, fields: [{ key: 'notes', label: 'Notes', multiline: true }] };
  const { document } = await mountTask(test, null, notes);
  assert.equal(document.querySelector('.difm-task-detail')?.hasAttribute('data-sparse'), false);
  const add = [...document.querySelectorAll<HTMLButtonElement>('.difm-task-content button')].find(({ textContent }) => textContent === 'Add notes');
  await click(add);
  const field = document.querySelector('dialog textarea[name="field-notes"]');
  assert.ok(field?.hasAttribute('data-jini-autofocus'), 'The editor opens at the notes');
});

it('heads a new to-do with back, its title and the actions, with no type or status label', async (test) => {
  const { document } = await mountTask(test, null);
  const header = document.querySelector('.difm-task-detail header');
  assert.equal(header?.querySelector('h2')?.textContent, 'Test task');
  assert.equal(header?.querySelector('.difm-task-status'), null);
  assert.equal(document.querySelector('.difm-task-type'), null);
  assert.deepEqual([...header?.querySelectorAll('button') ?? []].map(({ textContent }) => textContent),
    ['Back to tasks', 'Set a goal', 'Edit task', 'Move to Trash']);
  assert.equal(document.querySelector('.difm-task-metadata')?.textContent, '');
});

it('names a later status after the title, and a task type other than the to-do with the facts', async (test) => {
  const done: TaskDetail = { ...detail, task: { ...detail.task, status: 'done', typeId: 'job' } };
  const { document } = await mountTask(test, null, { ...type, id: 'job', name: 'Job application' }, done);
  assert.equal(document.querySelector('.difm-task-title .difm-task-status')?.textContent, 'Done');
  assert.equal(document.querySelector('.difm-task-title h2')?.textContent, 'Test task');
  assert.equal(document.querySelector('.difm-task-metadata')?.textContent, 'TypeJob application');
});
