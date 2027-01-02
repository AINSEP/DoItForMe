import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { schedulePageSize, type DesktopSchedule, type SchedulesBridge } from '@difm/contracts';
import { SchedulesPage } from '@difm/tasks/react';

type EditorProps = React.ComponentProps<typeof SchedulesPage>;
const context = { templates: [], deliveryTargets: [], engines: [], readers: [], chats: [] };

const t = (key: string) => key;
const ui = {
  useT: () => t,
  usePageTab: () => ({ tab: 'history', onTabChange: () => {} }),
  useTaskAction: () => ({ busy: false, error: '', run: () => {} }),
  useNotificationParameter: () => undefined,
  useFormats: () => ({ t, locale: 'en', number: String, date: String }),
  PageHeading: ({ actions }) => actions,
  EmptyState: () => null,
  IconButton: ({ label, onClick }) => React.createElement('button', { onClick }, label),
  requestSchedule: <T>(bridge: SchedulesBridge, input: Parameters<SchedulesBridge['request']>[0]) => bridge.request<T>(input),
  DialogForm: ({ children, actions, onSubmit }) => React.createElement('form', { onSubmit }, children, actions),
  Disclosure: ({ children }) => children,
  WorkspaceDialog: ({ children }) => children,
} satisfies Partial<EditorProps['ui']>;

function scheduleBridge(initial?: DesktopSchedule, rows?: DesktopSchedule[]) {
  const saved: Extract<Parameters<SchedulesBridge['request']>[0], { action: 'save' }>[] = [];
  const bridge: SchedulesBridge = {
    onChanged: () => () => {},
    request: async <T>(input: Parameters<SchedulesBridge['request']>[0]) => {
      if (input.action === 'list' && rows) {
        const { offset = 0, limit = rows.length } = input;
        return { schedules: rows.slice(offset, offset + limit), total: rows.length, proposals: [] } as T;
      }
      if (input.action === 'list') return { schedules: initial ? [initial] : [], proposals: [] } as T;
      if (input.action === 'context') return context as T;
      if (input.action === 'history') return [] as T;
      assert.equal(input.action, 'save');
      saved.push(input);
      return undefined as T;
    },
  };
  return { bridge, saved };
}

async function mountEditor(test: TestContext, initial?: DesktopSchedule, rows?: DesktopSchedule[]) {
  const { window } = new JSDOM('<main></main>');
  const { document } = window;
  const globals = { React, window, document, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true };
  const descriptors = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.body);
  test.after(async () => {
    await React.act(() => root.unmount());
    window.close();
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const { bridge, saved } = scheduleBridge(initial, rows);
  await React.act(async () => root.render(React.createElement(SchedulesPage, { ui: ui as unknown as EditorProps['ui'], bridge })));
  const openEditor = async (label: string) => {
    const button = [...document.querySelectorAll('button')].find((item) => item.textContent === label);
    assert.ok(button, label);
    await React.act(async () => button.click());
  };
  if (!rows) await openEditor(initial ? 'Edit schedule' : 'New schedule');
  const select = (label: string) => {
    const field = [...document.querySelectorAll('label')].find((node) => node.firstChild?.textContent === label)?.querySelector('select');
    assert.ok(field, label);
    return field;
  };
  const chooseJob = async (handler: string) => React.act(() => {
    const field = select('Job');
    field.value = handler;
    field.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  return { document, window, select, chooseJob, saved, click: openEditor };
}

test('a new prompt job selects Once and pre-fills the next local whole hour', async (test) => {
  test.mock.timers.enable({ apis: ['Date'], now: new Date(2030, 4, 12, 23, 42) });
  const { document, select, chooseJob } = await mountEditor(test);
  await chooseJob('run-prompt');
  assert.equal(select('Repeat').value, 'once');
  assert.equal(document.querySelector<HTMLInputElement>('[name=once]')?.value, '2030-05-13T00:00');
  await chooseJob('watch-url');
  assert.equal(select('Repeat').value, 'timed');
  await chooseJob('chat-retention');
  assert.equal(select('Repeat').value, 'timed');
});

async function submit({ document, window }: Pick<Awaited<ReturnType<typeof mountEditor>>, 'document' | 'window'>) {
  await React.act(async () => document.querySelector('form')?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
}

const feedWatch: DesktopSchedule = {
  id: '00000000-0000-4000-8000-000000000002', lastRunAt: null, nextRunAt: null, lastStatus: null, lastSummary: null,
  name: 'Release posts', job: { kind: 'model-free', handler: 'watch-feed', input: {
    url: 'https://example.org/feed', everyMinutes: 30, keywords: ['release'], fallbackUrls: ['https://example.org/backup'], top: 3 } },
  timing: { kind: 'cron', expression: '*/30 * * * *' }, timezone: 'UTC', enabled: true, catchUp: true,
  delivery: { kind: 'desktop' }, severity: 'normal', limits: { timeMs: 75_000, tokens: 0, costMicros: 0 },
};

test('editing a saved feed watch keeps it a feed watch with its address, keywords and backup pages', async (test) => {
  const { document, window, select, saved } = await mountEditor(test, feedWatch);
  assert.equal(select('Job').value, 'watch-url');
  assert.equal(select('Source format').value, 'feed');
  await submit({ document, window });
  const { lastRunAt: _ran, nextRunAt: _next, lastStatus: _status, lastSummary: _summary, id, ...input } = feedWatch;
  assert.deepEqual(saved.map(({ id, input }) => ({ id, input: JSON.parse(JSON.stringify(input)) as unknown })), [{ id, input }]);
});

test('a feed watch moved to another address and interval in the editor saves both', async (test) => {
  const { document, window, select, saved } = await mountEditor(test, feedWatch);
  document.querySelector<HTMLInputElement>('[name=url]')!.value = 'https://example.org/other';
  await React.act(() => {
    select('Repeat').value = 'hourly';
    select('Repeat').dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  await submit({ document, window });
  const job = saved[0]?.input.job;
  assert.ok(job?.handler === 'watch-feed');
  assert.deepEqual(job.input, { url: 'https://example.org/other', everyMinutes: 60, keywords: ['release'], fallbackUrls: [], top: 3 });
});

test('choosing page content for a feed watch makes it a page watch', async (test) => {
  const { document, window, select, saved } = await mountEditor(test, feedWatch);
  select('Source format').value = '';
  await submit({ document, window });
  assert.deepEqual(JSON.parse(JSON.stringify(saved[0]?.input.job)), { kind: 'model-free', handler: 'watch-url', input: { url: 'https://example.org/feed' } });
});

test('editing a recurring prompt keeps its saved cadence on submit', async (test) => {
  const initial: DesktopSchedule = {
    id: '00000000-0000-4000-8000-000000000001', lastRunAt: null, nextRunAt: null, lastStatus: null, lastSummary: null,
    name: 'Morning summary', job: { kind: 'agent', handler: 'run-prompt', input: { prompt: 'Summarize my notes' } },
    timing: { kind: 'weekly', weekday: 2, time: '09:30' }, timezone: 'UTC', enabled: true, catchUp: false,
    limits: { timeMs: 120_000, tokens: 6144, costMicros: 0 },
  };
  const { document, window, select, saved } = await mountEditor(test, initial);
  assert.equal(select('Repeat').value, 'timed');
  await React.act(async () => document.querySelector('form')?.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert.deepEqual(saved.map(({ id, input: { timing, timezone } }) => ({ id, timing, timezone })),
    [{ id: initial.id, timing: initial.timing, timezone: 'UTC' }]);
});


test('the schedules page moves through a long list and back', async test => {
  const initial: DesktopSchedule = {
    id: '00000000-0000-4000-8000-000000000001', lastRunAt: null, nextRunAt: null, lastStatus: null, lastSummary: null,
    name: 'Morning summary', job: { kind: 'agent', handler: 'run-prompt', input: { prompt: 'Summarize my notes' } },
    timing: { kind: 'weekly', weekday: 2, time: '09:30' }, timezone: 'UTC', enabled: true, catchUp: false,
    limits: { timeMs: 120_000, tokens: 6144, costMicros: 0 },
  };
  const rows = Array.from({ length: schedulePageSize * 2 + 1 }, (_, index) => ({ ...initial, id: String(index), name: 'Job [' + index + ']' }));
  const { document, click } = await mountEditor(test, undefined, rows);
  const visible = (index: number) => document.body.textContent.includes('Job [' + index + ']');
  assert.ok(visible(0) && !visible(schedulePageSize));
  await click('Next page');
  assert.ok(visible(schedulePageSize) && !visible(0));
  await click('Next page');
  assert.ok(visible(schedulePageSize * 2) && !visible(schedulePageSize));
  await click('Previous page');
  assert.ok(visible(schedulePageSize) && !visible(schedulePageSize * 2));
});
