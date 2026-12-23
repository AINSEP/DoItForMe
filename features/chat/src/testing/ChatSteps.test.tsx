import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { ChatMessage } from '@jini-ai/chat';
import { JSDOM } from 'jsdom';
import { act } from 'react';

type Status = 'pending' | 'in_progress' | 'completed';

const useT = () => (key: string, vars?: Record<string, string | number>) =>
  key.replace(/\{(\w+)\}/gu, (match, name: string) => String(vars?.[name] ?? match));

const reply = (statuses: Status[], runStatus = 'running'): ChatMessage => ({ id: 'reply', role: 'assistant', content: '', runStatus,
  events: [{ kind: 'tool_use', id: 'plan', name: 'TodoWrite',
    input: { todos: statuses.map((status, index) => ({ content: `Step ${index + 1}`, status })) } }] } as ChatMessage);

const user = { id: 'next', role: 'user', content: 'Something else' } as ChatMessage;

async function mount(t: TestContext) {
  const { window } = new JSDOM('<main></main>');
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true,
    HTMLElement: window.HTMLElement, Element: window.Element };
  Object.assign(globalThis, globals);
  // React DOM reads the DOM globals when first imported.
  const { createRoot } = await import('react-dom/client');
  const { ChatSteps, ChatStepsStatus } = await import('../react/ChatSteps.js');
  const container = window.document.querySelector('main')!;
  const root = createRoot(container);
  t.after(() => {
    act(() => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  const render = async (messages: ChatMessage[], busy = true) => {
    await act(async () => root.render(<>
      <ChatSteps messages={messages} busy={busy} useT={useT} />
      <ChatStepsStatus messages={messages} useT={useT} />
    </>));
  };
  return {
    render,
    list: () => container.querySelector('.difm-chat-steps'),
    toggle: () => container.querySelector<HTMLButtonElement>('.jini-op-todo-toggle')!,
    done: () => container.querySelector<HTMLButtonElement>('.jini-op-todo-done'),
    status: () => container.querySelector('[role="status"]')!.textContent,
    marks: () => [...container.querySelectorAll('.todo-item')].map((item) => item.className),
  };
}

test('the current reply shows its steps, folding to one line with the current step', async (t) => {
  const view = await mount(t);
  await view.render([reply(['completed', 'in_progress', 'pending'])]);
  assert.equal(view.toggle().getAttribute('aria-expanded'), 'true');
  assert.equal(view.marks().length, 3);
  assert.equal(view.status(), '1 of 3 steps done. Now: Step 2');
  await act(async () => view.toggle().click());
  assert.equal(view.toggle().getAttribute('aria-expanded'), 'false');
  // The folded count is finished steps only, the same number the status line says.
  assert.match(view.toggle().textContent!, /1\/3.*Step 2/u);
});

test('a stopped or failed run shows no step as still running', async (t) => {
  const view = await mount(t);
  for (const runStatus of ['canceled', 'failed']) {
    await view.render([reply(['completed', 'in_progress', 'pending'], runStatus)], false);
    assert.deepEqual(view.marks(), ['todo-item todo-completed', 'todo-item todo-stopped', 'todo-item todo-pending'], runStatus);
    assert.equal(view.status(), '1 of 3 steps done, then stopped', runStatus);
  }
});

test('a finished list can be dismissed', async (t) => {
  const view = await mount(t);
  await view.render([reply(['completed', 'in_progress'])]);
  assert.equal(view.done(), null);
  await view.render([reply(['completed', 'completed'], 'succeeded')], false);
  await act(async () => view.done()!.click());
  assert.equal(view.list(), null);
  assert.equal(view.status(), '2 of 2 steps done');
});

test('nothing shows without a plan, including after a new message', async (t) => {
  const view = await mount(t);
  await view.render([user]);
  assert.equal(view.list(), null);
  const planned = reply(['in_progress', 'pending'], 'succeeded');
  await view.render([planned, user], false);
  assert.ok(view.list());
  await view.render([planned, user, { id: 'second', role: 'assistant', content: 'Done.', events: [] } as ChatMessage], false);
  assert.equal(view.list(), null);
  assert.equal(view.status(), '');
});
