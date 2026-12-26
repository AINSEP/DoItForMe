import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ReactNode } from 'react';
import type { ExtensionUi } from '../react/ui.ts';

const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 50); }));
const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>;

test('a failed read of the added connectors shows as a failure with Retry, and Retry reads again', async (t) => {
  const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true });
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true,
    HTMLElement: window.HTMLElement, Element: window.Element };
  Object.assign(globalThis, globals);
  // React DOM reads the DOM globals when first imported.
  const { createRoot } = await import('react-dom/client');
  const { Connectors } = await import('../react/Connectors.js');
  let reads = 0;
  const mcp = {
    list: async () => { reads += 1; if (reads === 1) throw Object.assign(new Error('Store unavailable: Authorization: Bearer fixture-value-12345'), { code: 'DIFM_STORE' }); return []; },
    runSearch: async () => ({ listings: [], nextCursor: null, problems: [] }),
  };
  const ui = {
    useT: () => (text: string) => text, readBridge: () => ({ mcp }), Glyph: () => null, EmptyState: () => null,
    PageHeading: () => null, TabBar: () => null, TabPanel: Pass, ConfirmDialog: () => null,
    usePageTab: () => ({ tab: 'add', onTabChange: () => {} }),
  } as unknown as ExtensionUi;
  const container = window.document.querySelector('main')!;
  const root = createRoot(container);
  t.after(() => {
    act(() => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  act(() => root.render(<Connectors ui={ui} />));
  await settle();
  const alert = container.querySelector('[role="alert"]');
  assert.match(alert?.textContent ?? '', /Could not load installed connectors/u);
  assert.match(alert?.textContent ?? '', /\[DIFM_STORE\] Store unavailable/u);
  assert.doesNotMatch(container.textContent ?? '', /fixture-value-12345|No connectors added yet/u);
  const retry = [...alert!.querySelectorAll('button')].find((button) => button.textContent === 'Retry');
  assert.ok(retry);
  await act(async () => retry.click());
  await settle();
  assert.equal(container.querySelector('[role="alert"]'), null);
  assert.match(container.textContent ?? '', /No connectors added yet/u);
});
