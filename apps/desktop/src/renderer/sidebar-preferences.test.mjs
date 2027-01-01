import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement } from 'react';
import { I18nProvider } from '@jini-ai/ui';
import { AppSidebar, useUniquePanelIds } from './components/AppSidebar.tsx';
import { useInterfacePreferences } from './hooks/use-interface-preferences.ts';
import { mount, ui } from './workflow-fixture.mjs';

async function preferences(t, bridge) {
  let current;
  function Settings() {
    current = useInterfacePreferences({ bridge });
    return current.saveError || null;
  }
  function Shell({ ready }) {
    return ready && createElement(I18nProvider, { dictionaries: { en: {} }, fallbackLocale: 'en' }, createElement(Settings));
  }
  const view = await mount(t, Shell, { ready: false });
  view.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  globalThis.localStorage = view.window.localStorage;
  t.after(() => { delete globalThis.localStorage; });
  await view.render({ ready: true });
  return { ...view, current: () => current };
}

test('an older settings read cannot undo a sidebar change made during startup', async (t) => {
  const slow = Promise.withResolvers();
  const saves = [];
  const { current } = await preferences(t, { readDisplay: () => slow.promise,
    saveDisplay: async (input) => saves.push(input) });
  await act(async () => current().sidebar.setFilesPinned(true));
  await act(async () => slow.resolve({ ...current().preferences, sidebarFilesPinned: false }));
  assert.equal(current().sidebar.filesPinned, true);
  assert.deepEqual(saves, [{ sidebarFilesPinned: true }]);
});

test('a failed sidebar reorder can be retried and reloads the saved display after success', async (t) => {
  let attempts = 0;
  const { current, main } = await preferences(t, { readDisplay: async (defaults) => ({ ...defaults, sidebarCollapsed: attempts > 1 }),
    changeSidebar: async () => { if (++attempts === 1) throw new Error('offline'); } });
  const reorder = () => current().sidebar.changeOrder({ action: 'reset' });
  await act(async () => { assert.equal(await reorder(), false); });
  assert.match(main.textContent, /Could not save sidebar order/u);
  await act(async () => { assert.equal(await reorder(), true); });
  assert.equal(current().sidebar.collapsed, true);
  assert.equal(main.textContent, '');
});

test('expanding the sidebar in a file viewer changes only the file pin preference', async (t) => {
  const changes = [];
  const hooks = {
    ...ui, useUniquePanelIds, useNarrowWindow: () => false, useSidebar: () => ({ collapsed: false }),
    useLearningWaiting: () => 0, useSortableOrder: () => ({ ready: false }),
    useRevealCurrent() {}, useSidebarDrop() {}, useSidebarEmptyClickToggle() {},
  };
  const settings = { filesPinned: false, collapsed: false, setFilesPinned: (value) => changes.push(['files', value]),
    setCollapsed: (value) => changes.push(['general', value]) };
  function Shell() {
    return createElement(I18nProvider, { dictionaries: { en: {} }, fallbackLocale: 'en' },
      createElement(AppSidebar, { hooks, activeId: 'home', viewingFile: true, groups: [], preferences: settings }));
  }
  const { click } = await mount(t, Shell, {});
  await click('Expand sidebar');
  assert.deepEqual(changes, [['files', true]]);
});
