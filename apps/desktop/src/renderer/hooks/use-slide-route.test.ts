import { deepStrictEqual, strictEqual } from 'node:assert';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { replaceSlideAddress } from './use-slide-route.ts';

test('redirects legacy slide addresses without adding history or dropping presenter state', (t) => {
  const deck = '22000000-0000-4000-8000-000000000001';
  const slide = '22000000-0000-4000-8000-000000000002';
  const suffix = '/present/audience/' + slide + '?mode=rehearsal';
  const dom = new JSDOM('', { url: 'http://localhost/#/slides/' + deck + suffix });
  const { window } = dom;
  Object.assign(globalThis, { window, HashChangeEvent: window.HashChangeEvent });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'HashChangeEvent');
    window.close();
  });
  const seen: string[] = [];
  window.addEventListener('hashchange', (event) => seen.push(event.newURL));
  window.history.replaceState({ page: 1 }, '');
  const count = window.history.length;
  replaceSlideAddress('q3-launch-deck');
  replaceSlideAddress('q3-launch-deck');
  strictEqual(window.location.hash, '#/slides/q3-launch-deck' + suffix);
  strictEqual(window.history.length, count);
  deepStrictEqual(window.history.state, { page: 1 });
  deepStrictEqual(seen, [window.location.href]);
});
