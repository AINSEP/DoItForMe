import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { act } from 'react';

it('searches skills by name or description and opens one for reading', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost/#/skills', pretendToBeVisual: true });
  Object.assign(globalThis, { React, window, document: window.document, location: window.location, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, MutationObserver: window.MutationObserver, getComputedStyle: window.getComputedStyle,
    ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window), IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const { Skills } = await import('@difm/extensions/react');
  const plugin = (id: string, skill: string) => ({ id, name: id, enabled: true, skills: [{ name: skill, file: skill + '.md' }] });
  const text: Record<string, string> = { 'rota.md': '---\ndescription: Plans the ferry volunteers.\n---\n# Rota steps', 'soup.md': '# Soup' };
  const plugins = { list: async () => [plugin('harbor', 'rota'), plugin('kitchen', 'soup')], runFile: async ({ file }: { file: string }) => text[file] };
  const pass = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const ui = {
    useT: () => (key: string, values?: Record<string, string>) => key.replace(/\{(\w+)\}/gu, (_, name: string) => values?.[name] ?? ''),
    usePluginText: () => (key: string) => key, Glyph: () => null, readBridge: () => ({ plugins }), EmptyState: pass,
    InlinePageTabs: ({ tabs }: { tabs: { panel: React.ReactNode }[] }) => <div>{tabs[0]!.panel}</div>,
    WorkspaceDialog: ({ title, children }: { title: string; children: React.ReactNode }) => <div role="dialog" aria-label={title}>{children}</div>,
    Markdown: ({ children }: { children: string }) => <article>{children}</article>,
  };
  const root = createRoot(window.document.querySelector('main')!);
  test.after(async () => { await act(async () => root.unmount()); window.close(); });
  // The same wrapper the shell puts around this page. The reader needs the admin kit it provides.
  const { AdminPresentation } = await import('./admin-presentation.tsx');
  await act(async () => root.render(<AdminPresentation><Skills ui={ui as never} /></AdminPresentation>));
  for (let turn = 0; turn < 5; turn++) await act(async () => { await nextTurn(); });
  const names = () => [...window.document.querySelectorAll('.difm-skill-card strong')].map(({ textContent }) => textContent);
  const search = async (value: string) => act(async () => {
    const input = window.document.querySelector<HTMLInputElement>('input[type="search"]')!;
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  assert.deepEqual(names(), ['rota', 'soup']);
  await search('ferry');
  assert.deepEqual(names(), ['rota']);
  await search('nothing like this');
  assert.match(window.document.body.textContent!, /No skills match your search/u);
  await search('');
  await act(async () => window.document.querySelector<HTMLButtonElement>('button[aria-label="Read rota"]')!.click());
  for (let turn = 0; turn < 5; turn++) await act(async () => { await nextTurn(); });
  const dialog = window.document.querySelector('[role="dialog"]')!;
  assert.equal(dialog.querySelector('[data-preview-modal-title]')!.textContent, 'rota');
  assert.equal(dialog.querySelector('[data-preview-modal-subtitle]')!.textContent, 'harbor');
  assert.equal(dialog.querySelector('h3')!.textContent, 'rota.md');
  const lines = [...dialog.querySelectorAll('.jini-code-viewer__line-content')].map(({ textContent }) => textContent);
  assert.equal(lines.join('\n'), text['rota.md']);
});

it('puts search and Add a skill on one row, with no heading for groups until there is one', async (test) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost/#/skills' });
  Object.assign(globalThis, { React, window, document: window.document, location: window.location, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const { Skills } = await import('@difm/extensions/react');
  const plugins = { list: async () => [{ id: 'harbor', name: 'harbor', enabled: true, skills: [{ name: 'rota', file: 'rota.md' }] }], runFile: async () => '# Rota' };
  const pass = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const ui = {
    useT: () => (key: string) => key, usePluginText: () => (key: string) => key, Glyph: () => null, readBridge: () => ({ plugins }), EmptyState: pass,
    InlinePageTabs: ({ tabs }: { tabs: { panel: React.ReactNode }[] }) => <div>{tabs[0]!.panel}</div>,
    skillGroups: { list: async () => ({ groups: [], skills: [] }), subscribe: () => () => {} },
  };
  const root = createRoot(window.document.querySelector('main')!);
  test.after(async () => { await act(async () => root.unmount()); window.close(); });
  await act(async () => root.render(<Skills ui={ui as never} />));
  for (let turn = 0; turn < 5; turn++) await act(async () => { await nextTurn(); });
  const toolbar = window.document.querySelector('.difm-skill-toolbar');
  assert.ok(toolbar);
  assert.ok(toolbar.querySelector('input[type="search"]'));
  assert.equal(toolbar.querySelector('a.difm-skill-add')?.textContent, 'Add a skill');
  assert.equal(window.document.querySelector('h2'), null);
  assert.ok(toolbar.querySelector('button[aria-label="Add skill group"]'), 'a group can still be added');
});
