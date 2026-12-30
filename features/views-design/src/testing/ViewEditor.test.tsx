import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ComponentProps } from 'react';
import type { PersistedView, ViewDraft } from '@difm/contracts';
import type { BlockSources } from '../react/views/block-schema.ts';

const draft = (component: ViewDraft['spec']['nodes'][number]['component'], props: ViewDraft['params']): ViewDraft =>
  ({ spec: { title: 'Page', root: 'block', nodes: [{ id: 'block', component, props }] }, bindings: [], params: { total: 7 } });

async function mount(t: TestContext, initial: ViewDraft, sources: BlockSources = { widgets: [], listTools: async () => [] },
  options: { view?: PersistedView; settingsOnly?: boolean } = {}) {
  const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true });
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true, HTMLElement: window.HTMLElement, Element: window.Element };
  Object.assign(globalThis, globals);
  // React DOM reads the DOM globals when first imported.
  const { createRoot } = await import('react-dom/client');
  const { ViewEditor } = await import('../react/views/ViewEditor.js');
  const saved: ViewDraft[] = [];
  const revisions: (number | undefined)[] = [];
  const ui: ComponentProps<typeof ViewEditor>['ui'] = {
    // Fills placeholders as the app's translator does.
    t: (text, values) => text.replace(/\{(\w+)\}/g, (kept, name: string) => String(values?.[name] ?? kept)), useDeckList: () => ({ error: '' }), useBlockSources: () => sources,
    WorkspaceDialog: ({ children }) => <div>{children}</div>,
    DialogForm: ({ onSubmit, actions, children }) => <form onSubmit={onSubmit}>{children}{actions}</form>,
  };
  const container = window.document.querySelector('main')!;
  const root = createRoot(container);
  t.after(() => {
    act(() => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  await act(async () => root.render(<ViewEditor {...options} ui={ui} initial={initial} onClose={() => {}}
    onSave={async (next, revision) => { saved.push(next); revisions.push(revision); }} />));
  /** Sets a value the way typing does, so React's change handler sees it. */
  const type = (field: Element, value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const blur = (field: Element) => act(async () => { field.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true })); });
  const save = () => act(async () => { container.querySelector('form')!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
  const click = (name: string) => act(async () => {
    const button = [...container.querySelectorAll('button')].find((found) => found.textContent?.startsWith(name) || found.getAttribute('aria-label') === name);
    assert.ok(button, name);
    button.click();
  });
  const field = (label: string) => {
    const found = [...container.querySelectorAll('label')].find((element) => element.textContent?.trim() === label);
    assert.ok(found, label);
    return container.querySelector(`[id="${found.htmlFor}"]`) ?? found.querySelector('input')!;
  };
  return { container, saved, revisions, type, blur, save, click, field };
}

test('a component is edited as fields, and saving sends the changed values', async (t) => {
  const editor = await mount(t, draft('Stat', { label: 'Total', value: 'many' }));
  await editor.type(editor.field('Label'), 'Spent');
  await editor.type(editor.field('View title'), 'Money');
  await editor.save();
  assert.equal(editor.saved[0]?.spec.title, 'Money');
  assert.deepEqual(editor.saved[0]?.spec.nodes[0]?.props, { label: 'Spent', value: 'many' });
});

test('page settings edit scalar parameters and preserve structured and legacy values', async (t) => {
  const initial = draft('Markdown', { text: 'Report' });
  initial.params = { total: 7, filters: { year: 2026 }, 'legacy key': 'keep' };
  const view = { ...initial, revision: 7 } as PersistedView;
  const editor = await mount(t, initial, undefined, { view, settingsOnly: true });
  assert.equal(editor.container.querySelector('#difm-view-source'), null);
  await editor.type(editor.field('total'), '42');
  assert.equal(editor.field('total').closest('fieldset')?.querySelector('textarea'), null);
  await editor.save();
  assert.deepEqual(editor.saved[0], { ...initial, params: { ...initial.params, total: 42 } });
  assert.deepEqual(editor.revisions, [7]);
});

test('page settings save parameters when a newer widget version requires more fields', async (t) => {
  const initial = draft('Widget', { widget: 'plugin/clock', version: '1.0.0', config: { city: 'Lima' } });
  const widgets = [{
    qualifiedId: 'plugin/clock',
    version: '2.0.0',
    propsSchema: {
      type: 'object' as const,
      properties: { city: { type: 'string' as const }, format: { type: 'string' as const } },
      required: ['city', 'format'],
    },
  }];
  const view = { ...initial, revision: 7 } as PersistedView;
  const editor = await mount(t, initial, { widgets, listTools: async () => [] }, { view, settingsOnly: true });
  await editor.type(editor.field('total'), '42');
  await editor.save();
  assert.deepEqual(editor.saved, [{ ...initial, params: { total: 42 } }]);
  assert.deepEqual(editor.revisions, [7]);
});

test('page settings save parameters when hidden block text is valid after trimming', async (t) => {
  const paddedTitle = ` ${'A'.repeat(120)} `;
  const initial = draft('Card', { title: paddedTitle });
  initial.spec.nodes[0]!.children = ['table'];
  initial.spec.nodes.push({ id: 'table', component: 'DataTable', props: { columns: [paddedTitle] } });
  initial.bindings = [{ node: 'table', slot: 'rows', refresh: { mode: 'onOpen' },
    source: { kind: 'query', command: 'tasks.list', args: {} }, select: ['rows'] }];
  const view = { ...initial, revision: 7 } as PersistedView;
  const editor = await mount(t, initial, undefined, { view, settingsOnly: true });
  await editor.type(editor.field('total'), '42');
  await editor.save();
  assert.deepEqual(editor.saved, [{ ...initial, params: { total: 42 } }]);
});

test('page settings save a Markdown block whose text comes from a literal binding', async (t) => {
  const initial = draft('Markdown', {});
  initial.bindings = [{ node: 'block', slot: 'text', refresh: { mode: 'onOpen' },
    source: { kind: 'literal', value: 'Report' } }];
  const editor = await mount(t, initial, undefined, { settingsOnly: true });
  await editor.type(editor.field('total'), '42');
  await editor.save();
  assert.deepEqual(editor.saved, [{ ...initial, params: { total: 42 } }]);
});

test('a cleared page number stays empty and blocks saving until replaced', async (t) => {
  const initial = draft('Markdown', { text: 'Report' });
  initial.params = { total: 7, other: 9 };
  const editor = await mount(t, initial, undefined, { settingsOnly: true });
  const total = editor.field('total') as HTMLInputElement;
  await editor.type(total, '');
  await editor.type(editor.field('other'), '12');
  assert.equal(editor.field('total'), total);
  assert.equal(total.value, '');
  await editor.save();
  assert.equal(editor.saved.length, 0);
  assert.match(editor.container.textContent ?? '', /Enter a valid number in Page settings\./u);
  await editor.type(total, '4');
  assert.equal(total.value, '4');
  await editor.save();
  assert.deepEqual(editor.saved[0]?.params, { total: 4, other: 12 });
});

test('a view’s settings are edited as rows, and values nobody typed in are kept', async (t) => {
  const initial = draft('Markdown', { text: 'Report' });
  initial.params = { total: 7, notes: 'first\nsecond', carriage: 'first\rsecond' };
  const editor = await mount(t, initial);
  assert.equal(editor.container.querySelector('#difm-view-source'), null);
  assert.ok(!editor.container.querySelector('pre'));
  await editor.type(editor.container.querySelector('[aria-label="New name for Page settings"]')!, 'owner');
  await editor.click('Add entry to Page settings');
  await editor.click('Remove total from Page settings');
  await editor.save();
  assert.deepEqual(editor.saved[0]?.params, { notes: 'first\nsecond', carriage: 'first\rsecond', owner: '' });
});

test('a view’s blocks are renamed, moved, re-parented and removed with fields', async (t) => {
  const initial = draft('Stack', {});
  initial.spec.nodes[0]!.children = ['one', 'box', 'gone'];
  initial.spec.nodes.push({ id: 'one', component: 'Badge', label: 'One', props: { label: 'A' } },
    { id: 'box', component: 'Card', label: 'Box', props: {} },
    { id: 'gone', component: 'Badge', label: 'Gone', props: { label: 'B' } });
  const editor = await mount(t, initial);
  const controls = (name: string) => editor.container.querySelector(`[aria-label="Edit ${name}"]`)!;
  const press = (name: string, button: string) => act(async () => {
    const found = [...controls(name).querySelectorAll('button')].find((item) => item.textContent === button);
    assert.ok(found, button);
    found.click();
  });
  await press('One', 'Move block down');
  await press('Gone', 'Remove block');
  await act(async () => {
    const select = controls('One').querySelector('select')!;
    select.value = 'box';
    select.dispatchEvent(new (select.ownerDocument.defaultView!.Event)('change', { bubbles: true }));
  });
  await editor.type(editor.container.querySelector('input[maxlength="120"][value="One"]')!, 'First');
  await editor.save();
  assert.deepEqual(editor.saved[0]?.spec.nodes.map(({ id, label, children }) => [id, label, children]),
    [['block', undefined, ['box']], ['one', 'First', undefined], ['box', 'Box', ['one']]]);
});

test('a binding’s refresh and selector are fields, saved in the view’s own shape', async (t) => {
  const initial = draft('Stat', { label: 'Total' });
  initial.bindings = [{ node: 'block', slot: 'value', refresh: { mode: 'onOpen' },
    source: { kind: 'query', command: 'view.params', args: {} }, select: ['total'] }];
  const editor = await mount(t, initial);
  const selector = editor.field('Selector') as HTMLInputElement;
  assert.equal(selector.value, 'total');
  await editor.type(selector, 'rows/0/a~1b');
  const mode = editor.field('When') as HTMLSelectElement;
  await act(async () => {
    mode.value = String([...mode.options].findIndex((option) => option.textContent === 'On a timer') - 1);
    mode.dispatchEvent(new (mode.ownerDocument.defaultView!.Event)('change', { bubbles: true }));
  });
  await editor.save();
  assert.deepEqual(editor.saved[0]?.bindings, [{ ...initial.bindings[0], select: ['rows', 0, 'a/b'],
    refresh: { mode: 'interval', seconds: 60 } }]);
});

test('widget binding text that is not valid JSON blocks saving and is kept', async (t) => {
  const widgets = [{ qualifiedId: 'plugin/clock', version: '1.0.0', propsSchema: { type: 'object' as const, properties: {} } }];
  const editor = await mount(t, draft('Widget', { widget: 'plugin/clock', version: '1.0.0', config: {} }), { widgets, listTools: async () => [] });
  const text = editor.container.querySelector<HTMLTextAreaElement>('.difm-block-fields details textarea')!;
  await editor.type(text, '[{');
  await editor.save();
  assert.equal(editor.saved.length, 0);
  assert.equal(text.value, '[{');
  assert.match(editor.container.textContent ?? '', /Finish the field that is not valid JSON\./u);
});

test('a select field without options blocks saving', async (t) => {
  const editor = await mount(t, draft('Form', { fields: [{ name: 'size', label: 'Size', kind: 'select' }], action: { command: 'view.setParams', args: {} } }));
  await editor.save();
  assert.equal(editor.saved.length, 0);
  assert.match(editor.container.textContent ?? '', /Select fields need options\./u);
  assert.match(editor.container.textContent ?? '', /Fix the marked fields before saving\./u);
});

test('a property can take a page setting or a granted read tool, saved as a view binding', async (t) => {
  const editor = await mount(t, draft('Stat', { label: 'Total', value: 1 }),
    { widgets: [], listTools: async () => [{ id: 'crm', tool: 'count', label: 'CRM: count' }] });
  await editor.click('Use data for Value');
  await editor.click('CRM: count');
  await editor.save();
  assert.deepEqual(editor.saved[0]?.bindings, [{ node: 'block', slot: 'value', refresh: { mode: 'onOpen' },
    source: { kind: 'connector', target: 'external', id: 'crm', tool: 'count', args: {} } }]);
  await editor.click('Stop using data for Value');
  await editor.click('Use data for Value');
  await editor.click('Page setting');
  await editor.save();
  assert.deepEqual(editor.saved[1]?.bindings[0]?.source, { kind: 'query', command: 'view.params', args: {} });
  assert.deepEqual(editor.saved[1]?.bindings[0]?.select, ['total']);
});

test('a widget’s settings are drawn and checked from the plugin’s own schema', async (t) => {
  const widgets = [{ qualifiedId: 'plugin/clock', version: '1.0.0', propsSchema: { type: 'object' as const, properties: { city: { type: 'string' as const } }, required: ['city'] } }];
  const editor = await mount(t, draft('Widget', { widget: 'plugin/clock', version: '1.0.0', config: {} }), { widgets, listTools: async () => [] });
  await editor.save();
  assert.equal(editor.saved.length, 0);
  await editor.type(editor.field('city'), 'Lima');
  await editor.save();
  assert.deepEqual(editor.saved[0]?.spec.nodes[0]?.props['config'], { city: 'Lima' });
});
