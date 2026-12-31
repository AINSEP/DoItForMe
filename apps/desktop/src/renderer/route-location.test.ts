import { deepStrictEqual, equal } from 'node:assert/strict';
import { test } from 'node:test';
import { installRouteLinks, readRoute, subscribeRoute } from '@difm/contracts/route-location';
import { JSDOM } from 'jsdom';

test('an old #/ link lands on the plain path, both on load and when clicked on another page', async (context) => {
  const dom = new JSDOM('<a href="#/library/files?tab=recent">Saved link</a>', { url: 'http://localhost/#/connectors?tab=external-mcp' });
  const win = dom.window as unknown as Window & typeof globalThis;
  const before = { window: globalThis.window, Event: globalThis.Event };
  Object.assign(globalThis, { window: win, Event: win.Event });
  const stop = installRouteLinks(win);
  context.after(() => { stop(); Object.assign(globalThis, before); dom.window.close(); });
  equal(win.location.pathname + win.location.search + win.location.hash, '/connectors?tab=external-mcp');

  const seen: string[] = [];
  context.after(subscribeRoute(() => seen.push(readRoute(win)), win));
  const changed = new Promise((resolve) => win.addEventListener('hashchange', resolve, { once: true }));
  win.document.querySelector('a')!.click();
  await changed;
  equal(readRoute(win), '/library/files?tab=recent');
  equal(win.location.hash, '');
  // The page must follow the address, not stay on the one the link was clicked on.
  deepStrictEqual(seen.at(-1), '/library/files?tab=recent');
});
