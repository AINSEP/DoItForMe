import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ComponentProps, type ReactNode } from 'react';
import * as React from 'react';
import { ChatUsagePanel, RoutePreview } from '@difm/extensions/react';
import { loadLearningPage, type LearningUi } from '@difm/learning/react';

const translate = (key: string) => key;

async function mount(test: TestContext, node: ReactNode) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const { document } = window;
  Object.assign(globalThis, { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    Node: window.Node, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = document.querySelector('main')!;
  const root = createRoot(host);
  test.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  await act(async () => root.render(node));
  const press = async (name: string) => {
    const target = [...host.querySelectorAll('button')].find((item) => item.textContent === name);
    assert.ok(target, name);
    await act(async () => target.click());
  };
  return { window, host, press };
}

it('offers to read chat usage again after a failed read', async (test) => {
  let reads = 0;
  const totals = { turns: 0, turnsWithoutTokens: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, costTurns: 0, engines: [] };
  const ui = { useT: () => translate, readUsage: async () => {
    reads += 1;
    if (reads === 1) throw new Error('offline');
    return { today: totals, sevenDays: totals, thirtyDays: totals, chats: [], omittedChats: 0 };
  } };
  test.mock.method(console, 'error', () => undefined);
  const view = await mount(test, <ChatUsagePanel ui={ui as unknown as Parameters<typeof ChatUsagePanel>[0]['ui']} />);
  await act(async () => {
    view.host.querySelector('details')!.open = true;
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
  assert.match(view.host.querySelector('[role="alert"]')!.textContent!, /Could not read chat usage/u);
  await view.press('Retry');
  assert.match(view.host.querySelector('tbody th')!.textContent!, /^Today$/u);
});

it('shows chat usage as a table with the cost note once', async (test) => {
  const totals = { turns: 3, turnsWithoutTokens: 0, inputTokens: 1_250_000, outputTokens: 40, cachedTokens: 0, costTurns: 2, costUsd: 0.5, engines: [] };
  const group = { ...totals, engines: [{ ...totals, engine: 'claude' }, { ...totals, engine: 'codex', costUsd: undefined }] };
  const ui = { useT: () => translate, readUsage: async () => ({ today: group, sevenDays: group, thirtyDays: group, chats: [], omittedChats: 0 }) };
  const view = await mount(test, <ChatUsagePanel ui={ui as unknown as Parameters<typeof ChatUsagePanel>[0]['ui']} />);
  await act(async () => {
    view.host.querySelector('details')!.open = true;
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
  assert.equal(view.host.querySelectorAll('tbody tr').length, 9);
  assert.equal(view.host.textContent!.match(/not a bill/gu)?.length, 1);
  assert.equal(view.host.querySelector('tbody tr:last-child td:last-child')!.textContent, '—');
});

it('words cost to the cent, and does not repeat the numbers of a period that had one engine', async (test) => {
  const totals = { turns: 3, turnsWithoutTokens: 0, inputTokens: 10, outputTokens: 4, cachedTokens: 0, costTurns: 3, costUsd: 1.23456, engines: [] };
  const small = { ...totals, costUsd: 0.00423 };
  const one = { ...totals, engines: [{ ...totals, engine: 'claude' }] };
  const ui = { useT: () => translate, readUsage: async () => ({ today: one, sevenDays: small, thirtyDays: totals, chats: [], omittedChats: 0 }) };
  const view = await mount(test, <ChatUsagePanel ui={ui as unknown as Parameters<typeof ChatUsagePanel>[0]['ui']} />);
  await act(async () => {
    view.host.querySelector('details')!.open = true;
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
  const rows = [...view.host.querySelectorAll('tbody tr')];
  assert.equal(rows.length, 3, 'A single engine has no row of its own');
  assert.equal(rows[0]!.querySelector('th small')?.textContent, 'Claude Code');
  assert.deepEqual(rows.map((row) => row.querySelector('td:last-child')!.textContent), ['$1.23', '$0.0042', '$1.23']);
});

it('previews a plugin route by the plugin name and takes one preview at a time', async (test) => {
  let answer!: (value: unknown) => void;
  const ui = { useT: () => translate, usePluginText: () => translate };
  const plugins = [{ id: 'plugin-7f3a', name: 'weather', contributions: { displayName: 'Weather' } }];
  const bridge = { run: () => new Promise((resolve) => { answer = resolve; }) };
  const view = await mount(test, <RoutePreview
    ui={ui as unknown as Parameters<typeof RoutePreview>[0]['ui']}
    bridge={bridge as unknown as Parameters<typeof RoutePreview>[0]['bridge']}
    usePluginChoicesHook={() => plugins as never} />);
  await view.press('Preview');
  const button = [...view.host.querySelectorAll('button')].find((item) => item.textContent === 'Preview')!;
  assert.equal(button.disabled, true);
  await act(async () => answer({ mode: 'plugin', target: 'plugin-7f3a', active: true, permission: 'ask' }));
  assert.equal(button.disabled, false);
  const result = view.host.querySelector('[role="status"]')!.textContent!;
  assert.match(result, /Weather/u);
  assert.doesNotMatch(result, /plugin-7f3a/u);
});

it('says what accepting a tidy-up does, and does not call it done while it waits', async (test) => {
  const { default: LearningPage } = await loadLearningPage();
  const event = { id: 'one', groupId: 'one', kind: 'curator', action: 'archived', targetKey: 'skill-1', beforeText: 'Old skill',
    afterText: null, risk: 'risky', riskReasons: ['unused'], status: 'pending', trigger: 'curator', sourceRunId: null,
    sourceConversationId: null, sourceMessageId: null, createdAt: 0, decidedAt: null, undoOf: null };
  const learning = { page: { events: [event], nextOffset: null, pendingCount: 1 }, selected: event, selectedId: event.id,
    tab: 'needs-review', query: '', offset: 0, busy: false, error: '' };
  const ui = {
    useT: () => translate,
    useFormats: () => ({ t: translate, date: () => 'today' }),
    useLearningView: () => learning,
    PageHeading: ({ title }: { title: string }) => <h1>{title}</h1>,
    EmptyState: ({ title }: { title: string }) => <p>{title}</p>,
    IconButton: ({ label, icon: _icon, children, ...props }: ComponentProps<LearningUi['IconButton']>) =>
      <button type="button" aria-label={label} {...props}>{children}</button>,
    openPage: () => undefined,
  };
  const view = await mount(test, <LearningPage ui={ui as unknown as LearningUi} />);
  assert.match(view.host.textContent!, /Accept to archive this skill/u);
  assert.match(view.host.querySelector('.difm-learning-row')!.textContent!, /Archive suggested/u);
});

it('shows archived skills and overlaps together with the actions for their status', async (test) => {
  const { default: LearningPage } = await loadLearningPage();
  const applied = { id: 'one', kind: 'curator', targetKey: 'learned:old-notes', riskReasons: ['unused'], status: 'applied', canUndo: true, createdAt: 0 };
  const pending = { id: 'two', kind: 'curator', targetKey: 'learned:drafts', riskReasons: ['overlap:learned:review-drafts'], status: 'pending', canUndo: false, createdAt: 1 };
  const actions: unknown[] = [];
  const t = (key: string, values?: { name?: string }) => key.replace('{name}', values?.name ?? '');
  const ui = {
    useT: () => t, useFormats: () => ({ t, date: () => 'today' }),
    useLearningView: () => ({ tab: 'tidy-up', query: '', offset: 0, page: { events: [pending, applied] },
      undo: (id: string) => actions.push(id), decide: (input: unknown) => actions.push(input) }),
    PageHeading: ({ title }: { title: string }) => <h1>{title}</h1>,
    IconButton: ({ label, onClick }: ComponentProps<LearningUi['IconButton']>) =>
      <button type="button" aria-label={label} onClick={onClick} />,
  };
  const view = await mount(test, <LearningPage ui={ui as unknown as LearningUi} />);
  const rows = [...view.host.querySelectorAll('.difm-learning-curator-row')];
  assert.match(rows[0]?.textContent ?? '', /Archive suggested.*review-drafts/u);
  assert.match(rows[1]?.textContent ?? '', /Archived.*Not used for a long time/u);
  await act(async () => {
    rows[0]?.querySelector<HTMLButtonElement>('[aria-label="Discard"]')?.click();
    rows[1]?.querySelector<HTMLButtonElement>('[aria-label="Undo"]')?.click();
  });
  assert.deepEqual(actions, [{ id: 'two', accept: false }, 'one']);
});

it('suggests a Remember request when empty and labels recall as global', async (test) => {
  const { default: MemoryPage } = await import('@difm/chat/react').then(({ loadMemoryPage }) => loadMemoryPage());
  let saved = 0;
  const ui = {
    useT: () => (key: string, values: Record<string, string> = {}) => key.replace(/\{(\w+)\}/gu, (_, name) => values[name] ?? ''),
    useMemoryView: () => ({ summary: { saved, pending: 0, recall: { used: 0, limit: 2200 } },
      filter: { state: 'accepted', query: '', offset: 0 }, data: { entries: [], nextOffset: null } }),
    useChatTitles: () => [],
    PageHeading: ({ title }: { title: string }) => <h1>{title}</h1>,
    EmptyState: ({ title }: { title: string }) => <p>{title}</p>,
    IconButton: () => null,
  } as unknown as ComponentProps<typeof MemoryPage>['ui'];
  const bridge = {} as NonNullable<ComponentProps<typeof MemoryPage>['bridge']>;
  const empty = await mount(test, <MemoryPage bridge={bridge} ui={ui} />);
  assert.match(empty.host.textContent ?? '', /Remember I prefer short answers/u);
  saved = 1;
  const populated = await mount(test, <MemoryPage bridge={bridge} ui={ui} />);
  assert.match(populated.host.textContent ?? '', /Global recall uses 0 of 2200 characters/u);
});
