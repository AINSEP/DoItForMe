import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ComponentProps } from 'react';
import type { SecretCardUi } from '../react/ChatSecretCard.js';

type Status = 'pending' | 'saved' | 'expired';

const pending = { id: '00000000-0000-4000-8000-000000000001', status: 'pending', title: 'Test key', description: '', submitLabel: 'Save key',
  fields: [{ name: 'token', label: 'API key', required: true, masked: true }] };

async function mount(t: TestContext, status: () => Status) {
  const { window } = new JSDOM('<main></main>');
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true,
    HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, Element: window.Element };
  Object.assign(globalThis, globals);
  // React DOM reads the DOM globals when first imported.
  const { createRoot } = await import('react-dom/client');
  const { ChatSecretCard } = await import('../react/ChatSecretCard.js');
  const actions = { status: async () => ({ status: status() }), answer: async () => {} };
  const ui: SecretCardUi = {
    useT: () => (key: string) => key, actions: () => actions, noCaptureAttrs: {}, saved: () => {},
    VaultSecretInput: ({ label, toggleLabels: _toggles, ...props }) => <input aria-label={label} type="password" {...props} />,
  };
  const container = window.document.querySelector('main')!;
  const root = createRoot(container);
  t.after(() => {
    act(() => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  const render = async (runStreaming: boolean, events: unknown[] = [pending], onAnswered?: () => void) => {
    // The chat passes each event's `data`, not the event around it.
    const props = { ui, runStreaming, events, onAnswered } as unknown as ComponentProps<typeof ChatSecretCard>;
    await act(async () => root.render(<ChatSecretCard {...props} />));
  };
  return { container, render, input: () => container.querySelector<HTMLInputElement>('input[name="token"]') };
}

test('the form and what was typed stay after the reply stops streaming', async (t) => {
  const view = await mount(t, () => 'pending');
  await view.render(true);
  const input = view.input()!;
  input.value = 'typed';
  await view.render(false);
  assert.equal(view.input(), input);
  assert.equal(input.value, 'typed');
});

test('a reopened chat shows the form only when the card can still be answered', async (t) => {
  let status: Status = 'pending';
  const view = await mount(t, () => status);
  await view.render(false);
  assert.ok(view.input());
  status = 'expired';
  await view.render(true);
  await view.render(false);
  assert.equal(view.input(), null);
  assert.match(view.container.textContent!, /expired or was stopped/u);
});

test('a reopened chat shows a key saved after the reply ended', async (t) => {
  const view = await mount(t, () => 'saved');
  await view.render(false);
  assert.equal(view.input(), null);
  assert.match(view.container.textContent!, /Credential saved\./u);
});

test('the saved replacement clears the reply footer even with a live tool call left in the transcript', async (t) => {
  const { isAwaitingAnswer } = await import('@jini-ai/chat/react');
  const view = await mount(t, () => 'saved');
  const saved = { id: pending.id, status: 'saved' };
  const events = [
    { kind: 'tool_use', id: 'save', name: 'credential_save', input: {} },
    { kind: 'ext', name: 'mcp-ui', data: pending },
    { kind: 'ext', name: 'mcp-ui', data: saved },
  ] as const;
  let answered = false;
  const waiting = () => isAwaitingAnswer({ events }, { isAnsweredCard: () => answered });
  await view.render(true, [pending], () => { answered = true; });
  assert.equal(waiting(), true);
  await view.render(false, [pending, saved], () => { answered = true; });
  assert.match(view.container.textContent!, /Credential saved\./u);
  assert.equal(waiting(), false);
});
