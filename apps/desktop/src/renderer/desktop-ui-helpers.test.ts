import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { useConfirmController } from '@jini-ai/ui-kit/react';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { DifmBridge } from '../contracts/bridge.ts';
import { DownloadNotice } from './components/DownloadNotice.tsx';
import { TabBar, TabPanel } from './components/SectionTabs.tsx';
import { SettingsTabs } from './components/SettingsTabs.tsx';
import { useAppVersion } from './hooks/use-app-version.ts';
import { WorkspaceConfirmation } from './shared/WorkspaceDialog.tsx';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

async function mount(test: TestContext) {
  const { window } = new JSDOM('', { url: 'http://localhost/' });
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.body);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  return { window, document, render: (node: React.ReactNode) => React.act(async () => root.render(node)) };
}

const tabs = [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }, { id: 'c', label: 'Gamma' }];

it('moves backward to the last tab when the selected ID is absent', async (test) => {
  const { window, document, render } = await mount(test);
  const selected: string[] = [];
  const props = { active: 'missing', select: (id: string) => selected.push(id), group: 'sample', label: 'Sections' };
  await render(React.createElement(TabBar, { ...props, tabs }));
  const list = document.querySelector('[role="tablist"]');
  assert.ok(list);
  const press = (key: string) => list.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  assert.equal(press('ArrowUp'), true);
  assert.equal(press('ArrowLeft'), false);
  assert.deepEqual(selected, ['c']);
  assert.equal(document.activeElement?.id, 'sample-c');
  assert.equal(document.activeElement?.getAttribute('aria-controls'), 'sample-panel');
});

it('moves between group tabs and between the sections under them with the arrow keys', async (test) => {
  const { window, document, render } = await mount(test);
  const selected: string[] = [];
  const groups = [{ label: 'First', tabs }, { label: 'Second', tabs: [{ id: 'd', label: 'Delta' }] }];
  await render(React.createElement(SettingsTabs, { groups, active: 'a', select: (id: string) => selected.push(id), group: 'sample', label: 'Sections' }));
  const [top, sections] = document.querySelectorAll('[role="tablist"]');
  const press = (list: Element, key: string) => React.act(async () => {
    list.querySelector('[aria-selected="true"]')!.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
  await press(sections!, 'ArrowRight');
  await press(top!, 'ArrowRight');
  assert.deepEqual(selected, ['b', 'd']);
  assert.equal(document.querySelector('#sample-a')?.getAttribute('aria-controls'), 'sample-panel');
  assert.equal(document.querySelector('#sample-d'), null);
});

it('links the active tab and the rendered panel by ID', async (test) => {
  const { document, render } = await mount(test);
  await render([
    React.createElement(TabBar, { key: 'tabs', active: 'b', select() {}, group: 'sample', label: 'Sections', tabs }),
    React.createElement(TabPanel, { key: 'panel', group: 'sample', active: 'b', children: 'Content' }),
  ]);
  assert.equal(document.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby'), 'sample-b');
  assert.equal(document.querySelector('#sample-b')?.getAttribute('aria-controls'), 'sample-panel');
});

it('clears the version while the replacement bridge is still loading', async (test) => {
  const { document, render } = await mount(test);
  const bridge = { getAppVersion: async () => '1.2.3' } as DifmBridge;
  const next = deferred<string>();
  const replacement = { getAppVersion: () => next.promise } as DifmBridge;
  function Version({ bridge }: { bridge?: DifmBridge }) {
    return useAppVersion({ bridge });
  }
  await render(React.createElement(Version, { bridge }));
  assert.equal(document.body.textContent, '1.2.3');
  await render(React.createElement(Version, { bridge: replacement }));
  assert.equal(document.body.textContent, '');
  await React.act(async () => next.resolve('2.0.0'));
  assert.equal(document.body.textContent, '2.0.0');
  await render(React.createElement(Version));
  assert.equal(document.body.textContent, '');
});

it('arms the notice through the injected timer with an 18-second lifetime', async (test) => {
  const { document, render } = await mount(test);
  const useAutoDismiss: NonNullable<React.ComponentProps<typeof DownloadNotice>['useAutoDismiss']> = (options) => {
    assert.equal(options.effectiveTtl, 18_000);
    dismiss = options.onDismiss;
    return { leaving: false, fireDismiss() {} };
  };
  let dismiss: (() => void) | undefined;
  await render(React.createElement(DownloadNotice, { download: { id: 'id', path: '/saved' }, useAutoDismiss }));
  assert.equal(document.querySelector('[role="status"]')?.textContent, 'Download saved/saved');
  assert.ok(dismiss);
  await React.act(async () => dismiss?.());
  assert.equal(document.querySelector('[role="status"]'), null);
});

it('uses the confirmation controller to block duplicate submissions and surface failures', async (test) => {
  const { window, document, render } = await mount(test);
  const job = deferred<void>();
  let confirmations = 0;
  let cancellations = 0;
  let injected = false;
  const useController: typeof useConfirmController = (props) => {
    injected = true;
    return useConfirmController(props);
  };
  await render(React.createElement(WorkspaceConfirmation, {
    title: 'Remove item', body: 'Remove the selected item?', confirmLabel: 'Remove', tone: 'danger',
    onCancel: () => { cancellations += 1; },
    onConfirm: () => { confirmations += 1; return job.promise; },
    useController,
  }));
  assert.ok(injected);
  const form = document.querySelector('form');
  assert.ok(form);
  const submit = () => form.dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true }));
  await React.act(async () => { submit(); submit(); });
  assert.equal(confirmations, 1);
  assert.equal(document.querySelectorAll('button:enabled').length, 0);
  const dialog = document.querySelector('dialog');
  assert.ok(dialog);
  await React.act(async () => { dialog.dispatchEvent(new window.Event('cancel', { cancelable: true })); });
  assert.equal(cancellations, 0);
  await React.act(async () => job.reject(new Error('Synthetic failure')));
  assert.equal(document.querySelector('[role="alert"]')?.textContent, 'The action could not be completed.');
  assert.equal(document.querySelectorAll('button:enabled').length, 3);
});
