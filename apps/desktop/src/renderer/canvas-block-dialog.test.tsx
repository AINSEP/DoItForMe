import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ComponentProps } from 'react';
import type { PersistedView, ViewDraft } from '@difm/contracts';

const view = { id: 'page', revision: 1, spec: { title: 'Page', root: 'root', nodes: [
  { id: 'root', component: 'Stack', props: {}, children: ['total'] },
  { id: 'total', component: 'Stat', props: { label: 'Total', value: 'many' } },
] }, bindings: [], params: {} } as unknown as PersistedView;

/** A page to click in: the DOM globals React and the editor read. */
function page() {
  const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true, url: 'http://localhost/' });
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true, HTMLElement: window.HTMLElement,
    Element: window.Element, FormData: window.FormData, location: window.location, sessionStorage: window.sessionStorage };
  const before = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  Object.assign(globalThis, globals);
  window.HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  window.HTMLDialogElement.prototype.close = function close() { this.open = false; };
  const restore = () => {
    for (const [key, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    window.close();
  };
  return { window, restore };
}

async function mount(t: TestContext) {
  const { window, restore } = page();
  // React DOM reads the DOM globals when first imported.
  const { createRoot } = await import('react-dom/client');
  const { CanvasEditor, useCanvasEdit } = await import('./views/CanvasEditor.js');
  const saved: ViewDraft[] = [];
  const Canvas: ComponentProps<typeof CanvasEditor>['Canvas'] = ({ view: shown, decorate }) =>
    <>{shown.spec.nodes.map((node) => <div key={node.id}>{decorate?.(node)}</div>)}</>;
  const root = createRoot(window.document.querySelector('main')!);
  // Unmount while the DOM globals still exist.
  t.after(() => { act(() => root.unmount()); restore(); });
  await act(async () => root.render(<CanvasEditor bridge={{} as ComponentProps<typeof CanvasEditor>['bridge']} view={view} close={() => {}}
    save={async (draft) => { saved.push(draft); }} useT={() => (text) => text} useBlockSources={() => ({ widgets: [], listTools: async () => [] })}
    useCanvasEdit={useCanvasEdit} Canvas={Canvas} />));
  const click = (name: string) => act(async () => {
    const button = [...window.document.querySelectorAll('button')].find((found) => found.textContent?.startsWith(name));
    assert.ok(button, name);
    button.click();
  });
  /** Sets a value the way typing does, so React's change handler sees it. */
  const type = (field: Element, value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const submit = (form: Element) => act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
  return { window, saved, click, type, submit, dialog: () => window.document.querySelector('form.difm-block-settings') };
}

test('the block dialog edits settings as fields, not as JSON text', async (t) => {
  const editor = await mount(t);
  // A block's button names its kind; a block with no label of its own never shows its ID.
  await editor.click('Statistic');
  const dialog = editor.dialog();
  assert.ok(dialog);
  assert.equal(dialog.querySelector('textarea[name="props"]'), null);
  const label = [...dialog.querySelectorAll('label')].find((element) => element.textContent?.trim() === 'Label')!;
  await editor.type(dialog.querySelector(`[id="${label.htmlFor}"]`) ?? label.querySelector('input')!, 'Spent');
  await editor.submit(dialog);
  assert.equal(editor.dialog(), null);
  await editor.click('Save layout');

  assert.deepEqual(editor.saved[0]?.spec.nodes[1]?.props, { label: 'Spent', value: 'many' });
});
