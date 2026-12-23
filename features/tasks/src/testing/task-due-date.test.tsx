import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ReactNode } from 'react';
import type { ListedTaskType, Task, TasksBridge } from '@difm/contracts';
import { TaskEditor } from '../react/board/TaskEditor.tsx';
import type { TaskUi } from '../react/ui.ts';

const t = (key: string) => key;
const type = { id: 'to-do', name: 'To-do', statuses: {}, fields: [{ key: 'due-date', label: 'Due date' }] } as unknown as ListedTaskType;
const task: Task = {
  id: '00000000-0000-4000-8000-000000000000', title: 'Buy stamps', typeId: 'to-do', status: 'new',
  fields: { 'due-date': '2030-05-14T09:10:00-04:00' }, sourceUrl: null, reason: null, evidence: null, createdAt: '', updatedAt: '',
};

async function editor(context: { after: (cleanup: () => Promise<void>) => void }, saved: Task) {
  const { window } = new JSDOM('<main></main>');
  Object.assign(globalThis, { window, document: window.document, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  context.after(async () => { await act(async () => root.unmount()); window.close(); });
  const writes: unknown[] = [];
  const Wrap = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  const ui = {
    useT: () => t, useI18n: () => ({ t }), usePluginText: () => t, pluginTranslator: () => t, agentControl: () => ({}),
    useTaskAction: () => ({ error: '', busy: false, run: ({ work }: { work: () => Promise<void> }) => void work() }),
    invoke: async (_id: string, input: { fields: Record<string, string> }) => { writes.push(input.fields['due-date']); return saved; },
    WorkspaceDialog: Wrap, Disclosure: Wrap, IconButton: () => null, PriorityField: () => null,
    DialogForm: ({ children, actions, onSubmit }: Parameters<TaskUi['DialogForm']>[0]) =>
      <form onSubmit={onSubmit}>{children}{actions}</form>,
    DatePicker: ({ onSelect }: { onSelect: (date: string) => void }) =>
      <button type="button" id="pick" onClick={() => onSelect('2030-06-03')}>Pick</button>,
  } as unknown as TaskUi;
  await act(async () => root.render(<TaskEditor ui={ui} bridge={{} as TasksBridge} types={[type]} task={saved}
    onClose={() => {}} onSave={() => {}} />));
  const input = () => host.querySelector<HTMLInputElement>('[name="field-due-date"]')!;
  return {
    writes, input,
    type: (value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
      input().dispatchEvent(new window.Event('input', { bubbles: true }));
    }),
    pick: () => act(async () => host.querySelector<HTMLButtonElement>('#pick')!.click()),
    save: () => act(async () => host.querySelector<HTMLButtonElement>('[type="submit"]')!.click()),
  };
}

test('picking another day keeps the due time only when the whole timestamp is valid', async (context) => {
  const view = await editor(context, task);
  await view.pick();
  assert.equal(view.input().value, '2030-06-03T09:10:00-04:00');
  await view.type('2030-05-14T29:10:00-04:00');
  await view.pick();
  assert.equal(view.input().value, '2030-06-03');
});

test('a mistyped due date is not saved', async (context) => {
  const view = await editor(context, task);
  await view.type('2030-05-14T29:10:00-04:00');
  await view.save();
  assert.deepEqual(view.writes, []);
  await view.type('2030-06-01');
  await view.save();
  assert.deepEqual(view.writes, ['2030-06-01']);
});
