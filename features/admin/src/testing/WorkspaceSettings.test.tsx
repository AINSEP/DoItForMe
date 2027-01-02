import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ComponentProps } from 'react';
import { WorkspaceSettings } from '../react/WorkspaceSettings.tsx';

const t = (key: string) => key;
const cases = [
  ['[DIFM_INPUT] Cannot run operation backups.list. Choose another folder.', 'Choose another folder.'],
  ["Cannot read properties of undefined (reading 'id')", 'Could not load workspace backups.'],
] as const;

for (const [message, shown] of cases) {
  it(`a backup list that cannot load says: ${shown}`, async (test) => {
    const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
    Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
    const { createRoot } = await import('react-dom/client');
    const host = window.document.querySelector('main')!;
    const root = createRoot(host);
    test.mock.method(console, 'warn', () => {});
    test.after(async () => { await act(async () => root.unmount()); window.close(); });
    const backups = { onChanged: () => () => {},
      readIndex: async () => { throw new Error(`Error invoking remote method 'difm:command': Error: ${message}`); } };
    const props = { ui: { useT: () => t }, backups } as unknown as ComponentProps<typeof WorkspaceSettings>;
    await act(async () => root.render(<WorkspaceSettings {...props} />));
    assert.equal(host.querySelector('[role="alert"]')?.textContent, shown);
  });
}
