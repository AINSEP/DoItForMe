import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ComponentProps, type ReactNode } from 'react';
import { draftOf, type ViewDraft, type ViewNode } from '@difm/contracts';
import { createViewStore, type ViewStore } from '../main/composition/bridges/views-storage.ts';
import { migrateAppStorage } from '../main/app-storage-migrations.ts';

const onOpen = { mode: 'onOpen' as const };
const setting = (node: string, slot: string, name: string) =>
  ({ node, slot, source: { kind: 'query' as const, command: 'view.params' as const, args: {} }, select: [name], refresh: onOpen });
const start: ViewDraft = {
  spec: { title: 'Money', root: 'root', nodes: [
    { id: 'root', component: 'Stack', props: {}, children: ['intro', 'total', 'note', 'box'] },
    { id: 'intro', component: 'Markdown', label: 'Intro', props: { text: 'Hello' } },
    { id: 'total', component: 'Stat', label: 'Total', props: { label: 'Total', value: 0 } },
    { id: 'note', component: 'Badge', label: 'Note', props: { label: 'Draft' } },
    { id: 'box', component: 'Card', label: 'Box', props: {} },
  ] },
  bindings: [setting('total', 'value', 'spent'), setting('note', 'label', 'owner')],
  params: { spent: 7, budget: 900, owner: 'Me' },
};

/** A real saved page in a throwaway database. */
async function openStore(t: TestContext) {
  const folder = mkdtempSync(path.join(tmpdir(), 'difm-view-editor-'));
  const file = path.join(folder, 'app.db');
  const db = new DatabaseSync(file);
  await migrateAppStorage({ db, file });
  t.after(() => { db.close(); rmSync(folder, { recursive: true, force: true }); });
  const trash = {} as Parameters<typeof createViewStore>[0]['trash'];
  const store = createViewStore({ db, trash, changed: () => {} });
  const { id } = store.create({ draft: structuredClone(start), saved: true });
  return { store, id };
}

/** A page to click in: the DOM globals React and the editor read. */
async function browser(t: TestContext) {
  const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true, url: 'http://localhost/' });
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true, HTMLElement: window.HTMLElement,
    Element: window.Element, FormData: window.FormData, location: window.location, sessionStorage: window.sessionStorage };
  const before = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  Object.assign(globalThis, globals);
  window.HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  window.HTMLDialogElement.prototype.close = function close() { this.open = false; };
  const editors: (() => void)[] = [];
  t.after(() => {
    // Editors unmount first, while the DOM globals React reads still exist.
    for (const close of editors) close();
    for (const [key, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    window.close();
  });
  return { window, editors };
}

/** Opens the canvas editor on what the store holds now, as reopening the page does. */
async function openEditor({ window, editors }: Awaited<ReturnType<typeof browser>>, store: ViewStore, id: string) {
  // React DOM reads the DOM globals when first imported.
  const { createRoot } = await import('react-dom/client');
  const { CanvasEditor, useCanvasEdit } = await import('./views/CanvasEditor.js');
  const view = store.get({ id }).view;
  const Canvas: ComponentProps<typeof CanvasEditor>['Canvas'] = ({ view: shown, decorate }) => {
    const draw = (nodeId: string): ReactNode => {
      const node: ViewNode = shown.spec.nodes.find((found) => found.id === nodeId)!;
      return <section key={node.id} data-node={node.id}>{decorate?.(node)}{node.children?.map(draw)}</section>;
    };
    return <>{draw(shown.spec.root)}</>;
  };
  const main = window.document.createElement('main');
  window.document.body.append(main);
  const root = createRoot(main);
  let open = true;
  const close = () => { if (open) act(() => root.unmount()); open = false; main.remove(); };
  editors.push(close);
  await act(async () => root.render(<CanvasEditor bridge={{} as ComponentProps<typeof CanvasEditor>['bridge']} view={view} close={() => {}}
    save={async (draft, revision) => { store.edit({ id, revision }, draft); }} useT={() => (text, values) =>
      text.replace(/\{(\w+)\}/g, (_, name: string) => String(values?.[name]))}
    useBlockSources={() => ({ widgets: [], listTools: async () => [] })} useCanvasEdit={useCanvasEdit} Canvas={Canvas} />));
  const press = async (button: HTMLButtonElement | undefined | null) => {
    assert.ok(button);
    assert.equal(button.disabled, false, button.textContent ?? '');
    await act(async () => { button.click(); });
  };
  const button = (scope: ParentNode, name: string) => [...scope.querySelectorAll('button')]
    .find((found) => (found.getAttribute('aria-label') ?? found.textContent ?? '').startsWith(name));
  const inBlock = (node: string, name: string) =>
    press(button(main.querySelector(`[data-node="${node}"] > .difm-block-toolbar`)!, name));
  const click = (name: string) => press(button(main, name));
  const dialog = () => main.querySelector('form.difm-block-settings');
  const submit = () => act(async () => {
    dialog()!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  const order = () => [...main.querySelectorAll('[data-node="root"] > [data-node]')].map((found) => found.getAttribute('data-node'));
  const choose = (label: string, value: string) => act(async () => {
    const select = [...main.querySelectorAll('label')].find((found) => found.textContent?.startsWith(label))!.querySelector('select')!;
    select.value = value;
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  return { main, inBlock, click, dialog, submit, order, choose, close };
}

test('a person moves, removes, re-parents and re-binds blocks, saves, reopens and finds them so', async (t) => {
  const { store, id } = await openStore(t);
  const page = await browser(t);
  const editor = await openEditor(page, store, id);

  await editor.inBlock('total', 'Move block up');
  assert.deepEqual(editor.order(), ['total', 'intro', 'note', 'box']);
  await editor.inBlock('total', 'Move block down');
  await editor.inBlock('total', 'Move block down');
  assert.deepEqual(editor.order(), ['intro', 'note', 'total', 'box']);
  await editor.inBlock('note', 'Remove block');

  await editor.inBlock('intro', 'Intro');
  await editor.choose('Container', 'box');
  await editor.submit();
  assert.equal(editor.dialog(), null);

  await editor.inBlock('total', 'Total');
  await editor.click('Change data for Value');
  await editor.click('Page setting: budget');
  await editor.submit();
  assert.equal(editor.dialog(), null);
  await editor.click('Save layout');
  editor.close();

  const saved = draftOf(store.get({ id }).view);
  assert.deepEqual(saved.spec.nodes.map(({ id: node, children }) => [node, children]),
    [['root', ['total', 'box']], ['intro', undefined], ['total', undefined], ['box', ['intro']]]);
  assert.deepEqual(saved.bindings, [setting('total', 'value', 'budget')]);
  assert.deepEqual(saved.params, start.params);
  assert.deepEqual(saved.spec.nodes.find(({ id: node }) => node === 'total')?.props, { label: 'Total', value: 0 });

  const reopened = await openEditor(page, store, id);
  assert.deepEqual(reopened.order(), ['total', 'box']);
  assert.ok(reopened.main.querySelector('[data-node="box"] > [data-node="intro"]'));
  assert.equal(reopened.main.querySelector('[data-node="note"]'), null);
  await reopened.inBlock('total', 'Total');
  assert.match(reopened.dialog()!.textContent!, /Uses data: Page setting: budget/);
});
