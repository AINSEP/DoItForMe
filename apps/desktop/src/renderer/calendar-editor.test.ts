import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { CalendarPagePorts } from './composition/calendar-ui.ts';

async function mountCalendar(test: TestContext) {
  const dom = new JSDOM('<main></main>', { url: 'http://localhost/#/calendar' });
  const { window } = dom;
  const { document } = window;
  const globals = { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  // React detects input event support when its DOM renderer first loads.
  const { createRoot } = await import('react-dom/client');
  const { default: CalendarPage } = await import('../../../../plugins/agent/difm-calendar/src/react/calendar-page.tsx');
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
  return { document, click, window };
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

it('keeps edited clocks across All day, including overnight and rescheduled drafts', async (test) => {
  const { document, click, window } = await mountCalendar(test);
  await click('New event');
  const box = document.querySelector<HTMLInputElement>('input[type=checkbox]');
  assert.ok(box?.checked);
  const toggle = async () => React.act(async () => box.click());
  const dates = () => [...document.querySelectorAll<HTMLInputElement>('.difm-calendar-form-dates input')];
  const values = () => dates().map((field) => field.value);
  const fill = async (start: string, end: string) => {
    await React.act(async () => {
      dates().forEach((field, index) => {
        // Use the native setter so React observes the change as user input.
        const prototype = Object.getPrototypeOf(field);
        Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, index ? end : start);
        field.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    });
  };
  await toggle();
  assert.deepEqual(values().map((value) => value.slice(11)), ['09:00', '10:00']);
  await fill('2026-12-08T14:25', '2026-12-08T16:45');
  await toggle();
  assert.deepEqual(values(), ['2026-12-08', '2026-12-09']);
  await fill('2026-12-12', '2026-12-13');
  await toggle();
  assert.deepEqual(values(), ['2026-12-12T14:25', '2026-12-12T16:45']);
  await fill('2026-12-12T23:15', '2026-12-13T01:20');
  await toggle();
  await toggle();
  assert.deepEqual(values(), ['2026-12-12T23:15', '2026-12-13T01:20']);
  // The reported sequence: All day on and straight back off keeps the clocks.
  await fill('2026-12-15T08:05', '2026-12-15T09:10');
  await toggle();
  await toggle();
  assert.deepEqual(values(), ['2026-12-15T08:05', '2026-12-15T09:10']);
});
