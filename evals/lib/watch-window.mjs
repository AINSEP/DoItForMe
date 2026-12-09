import assert from 'node:assert/strict';

export function reuseWatchWindow({ headed, newWindowPerCase, captureDir, browserFixture, disabledCalendar }) {
  return headed && !newWindowPerCase && !captureDir && !browserFixture && !disabledCalendar;
}

export async function createWatchWindow({ browser, viewport }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Page.enable');
  let clockScript;
  let localOrigins = new Set();
  await context.route(/^https?:/iu, (route) => localOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());

  async function park() {
    // Retire the old document before its host stops. The next host can bind the same port.
    localOrigins = new Set();
    for (const other of context.pages()) if (other !== page) await other.close();
    await page.goto('about:blank');
    await cdp.send('Page.resetNavigationHistory');
  }

  return {
    context, page, park,
    async prepare(url, clock) {
      await park();
      if (clockScript) {
        await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: clockScript });
        clockScript = undefined;
      }
      const host = new URL(url);
      localOrigins = new Set([host.origin, `http://127.0.0.1:${host.port}`]);
      await context.clearCookies();
      await context.clearPermissions();
      for (const origin of localOrigins) {
        await cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' });
        // A script-free document lets us clear tab-scoped storage and verify the origin
        // before any application code runs. Checking the alias covers both allowed hosts.
        const probe = new URL('/__difm_eval_storage_probe__', origin).href;
        const fulfill = (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Preparing eval case</title>' });
        await page.route(probe, fulfill);
        try {
          await page.goto(probe, { waitUntil: 'domcontentloaded' });
          assert.equal(page.url(), probe);
          const { notifications, ...storage } = await page.evaluate(async () => {
            window.name = '';
            sessionStorage.clear();
            return {
              local: localStorage.length, session: sessionStorage.length,
              databases: (await indexedDB.databases()).length, caches: (await caches.keys()).length,
              workers: (await navigator.serviceWorker.getRegistrations()).length,
              workerControlsPage: Boolean(navigator.serviceWorker.controller),
              notifications: (await navigator.permissions.query({ name: 'notifications' })).state,
            };
          });
          assert.deepEqual(storage, { local: 0, session: 0, databases: 0, caches: 0, workers: 0, workerControlsPage: false },
            `The eval origin is not clean: ${origin}`);
          // Headless Chromium can report 'denied' by default rather than 'prompt'.
          assert.notEqual(notifications, 'granted', `The eval origin retained notification permission: ${origin}`);
        } finally {
          await page.unroute(probe, fulfill);
        }
      }
      assert.deepEqual(await context.cookies(), [], 'The eval context retained cookies');

      await cdp.send('Emulation.setTimezoneOverride', { timezoneId: clock?.timeZone ?? '' });
      await cdp.send('Emulation.setLocaleOverride', { locale: clock ? 'en-US' : '' });
      if (clock) {
        ({ identifier: clockScript } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: clock.init }));
      }
    },
  };
}
