import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import type { ViewDraft, ViewNode } from '@difm/contracts';

/** One block's fields over a draft that follows what is typed, as both editors hold it. */
async function mount(t: TestContext, component: ViewNode['component'], props: ViewDraft['params']) {
  const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true });
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true, HTMLElement: window.HTMLElement, Element: window.Element };
  Object.assign(globalThis, globals);
  // React DOM reads the DOM globals when first imported.
  const { createRoot } = await import('react-dom/client');
  const { BlockFields } = await import('../react/views/BlockFields.js');
  const main = window.document.querySelector('main')!;
  const root = createRoot(main);
  t.after(() => {
    act(() => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  const state = { props };
  const draw = () => root.render(<BlockFields node={{ id: 'block', component }} props={state.props} bindings={[]} params={{}}
    sources={{ widgets: [], listTools: async () => [] }} t={(text) => text}
    change={(next) => { state.props = next.props; draw(); }} />);
  await act(async () => draw());
  const field = (label: string) => {
    const found = [...main.querySelectorAll('label')].find((element) => element.textContent?.trim() === label);
    assert.ok(found, label);
    return main.querySelector<HTMLInputElement>(`[id="${found.htmlFor}"]`)!;
  };
  const type = (label: string, value: string) => act(async () => {
    const input = field(label);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  return { state, field, type };
}

test('a date and a worded statistic are plain fields', async (t) => {
  const date = await mount(t, 'DateTime', { value: '2026-12-01' });
  assert.equal(date.field('Value').tagName, 'INPUT');
  assert.equal(date.field('Value').value, '2026-12-01');
  await date.type('Value', '2026-12-24');
  assert.deepEqual(date.state.props, { value: '2026-12-24' });
});

test('a worded statistic stays a plain field while it is retyped', async (t) => {
  const stat = await mount(t, 'Stat', { label: 'Total', value: 'many' });
  assert.equal(stat.field('Value').value, 'many');
  await stat.type('Value', '12');
  assert.equal(stat.field('Value').tagName, 'INPUT');
  assert.deepEqual(stat.state.props, { label: 'Total', value: '12' });
});

test('a link button takes its address in a field', async (t) => {
  const button = await mount(t, 'Button', { label: 'Open', action: { command: 'link.open', args: {} } });
  await button.type('Url', 'https://example.com/');
  assert.deepEqual(button.state.props['action'], { command: 'link.open', args: { url: 'https://example.com/' } });
});

test('a query’s arguments are typed by its own rules, and a tool’s stay open', async () => {
  const { dataPort } = await import('../react/views/block-schema.js');
  const argumentsOf = (source: Extract<ViewDraft['bindings'][number]['source'], { kind: 'query' | 'connector' }>) => {
    const port = dataPort({ node: 'table', component: 'DataTable', params: {}, t: (text) => text, listTools: async () => [], change() {},
      bindings: [{ node: 'table', slot: 'rows', source, refresh: { mode: 'onOpen' } }] });
    const details = port.detailsSchema!({ path: ['rows'] } as Parameters<NonNullable<typeof port.detailsSchema>>[0]);
    return (details as { properties: { arguments?: { properties?: Record<string, { type?: string }>; additionalProperties?: boolean } } }).properties.arguments;
  };
  const tasks = argumentsOf({ kind: 'query', command: 'tasks.list', args: { format: 'table', limit: { $param: 'count' } } })!.properties!;
  assert.deepEqual(Object.keys(tasks).sort(), ['due', 'fields', 'format', 'limit', 'query', 'readiness', 'sort', 'status']);
  assert.equal(tasks['due']!.type, 'string');
  assert.equal(tasks['limit']!.type, undefined);
  assert.equal(argumentsOf({ kind: 'query', command: 'calendar.today', args: {} }), undefined);
  assert.equal(argumentsOf({ kind: 'connector', target: 'external', id: 'crm', tool: 'count', args: {} })!.additionalProperties, true);
});
