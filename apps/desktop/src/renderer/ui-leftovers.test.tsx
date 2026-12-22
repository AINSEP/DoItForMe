import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ReactNode } from 'react';
import * as React from 'react';
import { SkillHistoryDialog, SkillLearning, useSkillsQuery, type ExtensionUi, type SkillReviewActions } from '@difm/extensions/react';
import {
  MessagingSettings, NotificationBell, NotificationSettings, useMessagingList, useNotificationInbox, usePreferences,
  type BellUi, type MessagingControls, type MessagingUi, type NotificationSettingsUi,
} from '@difm/messaging-notify/react';

const translate = (key: string) => key;
const errorText = () => 'Could not load.';

async function mount(test: TestContext, node: ReactNode) {
  const { window } = new JSDOM('<main></main><p id="outside">Page</p>', { url: 'http://localhost' });
  const { document } = window;
  Object.assign(globalThis, { React, window, document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = document.querySelector('main')!;
  const root = createRoot(host);
  test.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  await act(async () => root.render(node));
  const button = (name: string) => [...host.querySelectorAll('button')]
    .find((item) => item.textContent === name || item.getAttribute('aria-label') === name);
  const press = async (name: string) => {
    const target = button(name);
    assert.ok(target, name);
    await act(async () => target.click());
  };
  return { window, document, host, button, press };
}

function failOnce<T>(value: T) {
  let calls = 0;
  return async () => {
    calls += 1;
    if (calls === 1) throw new Error('offline');
    return value;
  };
}

it('closes the notification inbox on an outside press, Escape and a followed link, keeping the bell focused', async (test) => {
  const open: boolean[] = [];
  const ui = {
    useT: () => translate,
    useI18n: () => ({ t: translate, locale: 'en', setLocale: () => undefined }),
    useNotificationInbox,
    IconButton: ({ label, icon: _icon, children, ...props }) => <button type="button" aria-label={label} {...props}>{children}</button>,
    shortUrl: (url: string) => url,
    errorText,
    acknowledge: async () => undefined,
    setOpen: async (next: boolean) => { open.push(next); },
    act: async () => undefined,
  } satisfies Partial<BellUi>;
  const entry = {
    event: { id: 'one', at: 0, title: 'Title', body: '[Read](https://example.com/a)', target: { kind: 'inbox' } },
    status: 'delivered', attempts: 1, readAt: null,
  };
  const reads = { onChanged: () => () => {}, inbox: async () => ({ entries: [entry], unread: 1 }) };
  const view = await mount(test, <NotificationBell ui={ui as unknown as BellUi}
    reads={reads as unknown as Parameters<typeof NotificationBell>[0]['reads']} />);
  const bell = view.host.querySelector('button')!;
  const panel = () => view.host.querySelector('section');
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
  const openInbox = async () => {
    await act(async () => bell.click());
    assert.ok(panel());
  };

  await openInbox();
  await act(async () => { view.document.querySelector('#outside')!.dispatchEvent(new view.window.Event('pointerdown', { bubbles: true })); });
  await settle();
  assert.equal(panel(), null);
  assert.equal(view.document.activeElement, bell);

  await openInbox();
  await act(async () => { view.document.body.dispatchEvent(new view.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  await settle();
  assert.equal(panel(), null);
  assert.equal(view.document.activeElement, bell);

  await openInbox();
  const link = view.host.querySelector('a')!;
  link.addEventListener('click', (event) => event.preventDefault());
  await act(async () => link.click());
  await settle();
  assert.equal(panel(), null);
  assert.equal(view.document.activeElement, bell);
  assert.equal(open.at(-1), false);
});

it('retries notification preferences that failed to load', async (test) => {
  const ui = { useT: () => translate, usePreferences, errorText, useDesktopPermission: () => ({ state: undefined, error: '' }) };
  const reads = { onChanged: () => () => {}, preferences: failOnce({ triggers: {}, quietHours: null }) };
  const view = await mount(test, <NotificationSettings ui={ui as unknown as NotificationSettingsUi}
    reads={reads as unknown as Parameters<typeof NotificationSettings>[0]['reads']} />);
  await view.press('Retry');
  assert.equal(view.button('Retry'), undefined);
  assert.ok(view.button('Save preferences'));
});

it('retries a messaging channel list that failed to load', async (test) => {
  const ui = { useT: () => translate, useMessagingList };
  const bridge = { list: failOnce([]) } as unknown as MessagingControls;
  const view = await mount(test, <MessagingSettings ui={ui as unknown as MessagingUi} bridge={bridge} />);
  await view.press('Retry');
  assert.equal(view.button('Retry'), undefined);
  assert.match(view.host.textContent!, /Enable a channel plugin/);
});

it('retries skill history that failed to load', async (test) => {
  const ui = { useT: () => translate };
  const load = failOnce({ managed: [], proposals: [] });
  const bridge = { onChanged: () => () => {}, run: () => load() } as unknown as SkillReviewActions;
  const view = await mount(test, <SkillLearning useSkillsQueryHook={useSkillsQuery} ui={ui as unknown as ExtensionUi} bridge={bridge} />);
  await view.press('Retry');
  assert.equal(view.host.querySelector('[role="alert"]'), null);
  assert.equal(view.button('Retry'), undefined);
});

it('shares a learned skill as a file from its history, and links to it', async (test) => {
  const ui = { useT: () => translate, WorkspaceDialog: ({ children }: { children: ReactNode }) => <div>{children}</div> };
  const sent: unknown[] = [];
  const history = { skill: { key: 'learned:weekly-review', name: 'weekly-review', versionId: 'one', archived: false, useCount: 0 },
    versions: [{ id: 'one', version: 1, createdAt: 0 }], content: 'Steps.' };
  const bridge = { onChanged: () => () => {}, run: async (request: { action: string }) => {
    if (request.action === 'history') return history;
    sent.push(request);
    return { page: '#/library/1' };
  } } as unknown as SkillReviewActions;
  const view = await mount(test, <SkillHistoryDialog ui={ui as unknown as ExtensionUi} bridge={bridge} skillKey="learned:weekly-review" close={() => {}} />);
  await view.press('Share as a file');
  assert.deepEqual(sent, [{ action: 'export', key: 'learned:weekly-review' }]);
  assert.equal(view.host.querySelector('a')?.getAttribute('href'), '#/library/1');
});
