// Browser integration of the watch-window lifecycle, not an eval or demo-script run.
// Run with node --test evals/lib/watch-window.test.mjs (optionally set DIFM_CLOUD_CHROMIUM).
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { launchBrowser } from './browser.mjs';
import { createDemoClock } from './demo-clock.mjs';
import { createWatchWindow, reuseWatchWindow } from './watch-window.mjs';

test('only ordinary headed cases use the watch window', () => {
  assert.equal(reuseWatchWindow({ headed: true }), true);
  assert.equal(reuseWatchWindow({ headed: false }), false);
  for (const exception of ['newWindowPerCase', 'captureDir', 'browserFixture', 'disabledCalendar']) {
    assert.equal(reuseWatchWindow({ headed: true, [exception]: true }), false, exception);
  }
});

test('three scripted fixture passes keep the same page but start clean', { timeout: 60_000 }, async (t) => {
  const server = createServer((req, res) => {
    if (req.url === '/sw.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end("self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));");
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<!doctype html><title>Disposable demo fixture</title>');
    }
  });
  await new Promise((resolve, reject) => server.listen(0, resolve).once('error', reject));
  t.after(() => { server.close(); });
  const browser = await launchBrowser({ executable: process.env.DIFM_CLOUD_CHROMIUM });
  t.after(() => browser.server.close());
  const fixture = await createWatchWindow({ browser: browser.browser, viewport: { width: 1440, height: 900 } });
  const { context, page } = fixture;
  const host = `http://localhost:${server.address().port}`;
  const alias = host.replace('localhost', '127.0.0.1');

  async function poison(label, url) {
    await context.grantPermissions(['notifications'], { origin: new URL(url).origin });
    await context.addCookies([{ name: 'leak', value: label, url, httpOnly: true }]);
    await page.evaluate(async (marker) => {
      localStorage.setItem('leak', marker);
      sessionStorage.setItem('leak', marker);
      await new Promise((resolve, reject) => {
        const request = indexedDB.open(marker, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('data');
        request.onsuccess = () => { request.result.close(); resolve(); };
        request.onerror = () => reject(request.error);
      });
      await caches.open(marker);
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    }, label);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    assert.deepEqual(await page.evaluate(async () => [
      localStorage.getItem('leak'), sessionStorage.getItem('leak'),
      (await indexedDB.databases())[0].name, (await caches.keys())[0],
      (await navigator.serviceWorker.getRegistrations()).length, Notification.permission,
    ]), [label, label, label, label, 1, 'granted']);
  }

  for (const [index, [label, origin, timeZone]] of [
    ['calendar', host, 'America/Los_Angeles'],
    ['docs', host, 'Asia/Tokyo'],
    ['reminders', alias, undefined],
  ].entries()) {
    const url = `${origin}/${label}`;
    const now = `2026-12-0${index + 1}T18:00:00Z`;
    const dataDir = await mkdtemp(path.join(os.tmpdir(), 'difm-watch-clock-'));
    t.after(() => rm(dataDir, { recursive: true, force: true }));
    const clock = timeZone && createDemoClock({ clock: { now, timeZone }, dataDir });
    await fixture.prepare(url, clock);
    assert.deepEqual(context.pages(), [page]);
    await page.goto(url);
    const observed = await page.evaluate(() => ({
      now: Date.now(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      clockInstalled: typeof globalThis.__advanceDemoClock === 'function',
    }));
    assert.equal(observed.clockInstalled, Boolean(clock));
    if (clock) {
      assert.equal(observed.zone, timeZone);
      assert.ok(Math.abs(observed.now - clock.now()) < 1000);
    } else {
      assert.ok(Math.abs(observed.now - Date.now()) < 1000);
    }
    t.diagnostic(`pass ${index + 1} (${label}): same page, clean cookies/permissions/storage/workers, correct clock`);
    if (index === 0) {
      await poison('case-one-primary', url);
      await page.goto(alias);
      await poison('case-one-alias', alias);
      await context.newPage();
      await fixture.park();
      assert.equal(await page.evaluate(() => history.length), 1);
    } else if (index === 1) {
      await poison('case-two-primary', url);
      await page.goto(alias);
      await poison('case-two-alias', alias);
    }
  }
});
