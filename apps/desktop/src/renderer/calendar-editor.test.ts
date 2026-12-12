import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import type { CalendarPagePorts } from './composition/calendar-ui.ts';
import CalendarPage from '../../../../plugins/agent/difm-calendar/src/react/calendar-page.tsx';

async function mountCalendar(test: TestContext) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/calendar' });
  const { window } = dom;
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const root = createRoot(document.body);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  const t = (key: string) => key;
  const ui = {
    usePageSection: () => null, usePageHash: () => '#/calendar', pageTab: () => ({}), agentControl: () => ({}),
    useT: () => t, useI18n: () => ({ t, locale: 'en' }),
    IconButton: ({ label, onClick }: { label: string; onClick: () => void }) => React.createElement('button', { onClick }, label),
  } as unknown as CalendarPagePorts['ui'];
  const bridge = {
    onChanged: () => () => {},
    request: async ({ action }: { action: string }) => {
      if (action === 'refresh') throw new Error('Command declined.');
      if (action === 'context') return { tab: 'events', range: null };
      return { entries: [], canCreate: true, canUpdate: true };
    },
  } as CalendarPagePorts['bridge'];
  await React.act(async () => root.render(React.createElement(CalendarPage, { ui, bridge })));
  const click = async (label: string) => {
    const button = [...document.querySelectorAll('button')].find((item) => item.textContent === label);
    assert.ok(button);
    await React.act(async () => button.click());
  };
  return { document, click };
}

it('clears a previous decline when starting a new calendar draft', async (test) => {
  const { document, click } = await mountCalendar(test);
  await click('Refresh calendar');
  assert.equal(document.querySelector('[role=alert]')?.textContent, 'Command declined.');
  await click('New event');
  assert.ok(document.querySelector('form'));
  assert.equal(document.querySelector('[role=alert]'), null);
  await click('Cancel');
  assert.equal(document.querySelector('[role=alert]'), null);
});
