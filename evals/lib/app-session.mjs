import path from 'node:path';
import { captureSettings, cloudLabel, startCapture } from './demo/cloud.mjs';

// Before watch-window reuse, every case opened a context. Reuse clears browser storage instead.
async function parkRenderer({ page, context, origin }) {
  for (const other of context.pages()) if (other !== page) await other.close();
  const probe = origin + '/__difm_eval_reset__';
  await page.route(probe, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  const cdp = await context.newCDPSession(page);
  try {
    await page.goto(probe, { waitUntil: 'domcontentloaded' });
    await cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' });
    const leftovers = await page.evaluate(async () => {
      window.name = '';
      sessionStorage.clear();
      return Object.entries({
        'local storage': localStorage.length, 'session storage': sessionStorage.length,
        'IndexedDB': (await indexedDB.databases()).length, 'cache storage': (await caches.keys()).length,
        'service workers': (await navigator.serviceWorker.getRegistrations()).length,
      }).filter(([, count]) => count).map(([name]) => name);
    });
    await cdp.send('Page.resetNavigationHistory');
    return leftovers;
  } finally {
    await cdp.detach();
    await page.unroute(probe);
  }
}

async function configureContext({ context, url, reminder, captureDir }) {
  const { origin, port } = new URL(url);
  const origins = new Set([origin, `http://127.0.0.1:${port}`]);
  await context.route(/^https?:/iu, (route) => origins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  if (reminder) await context.grantPermissions(['notifications'], { origin });
  if (captureDir) {
    await startCapture(context);
    await context.tracing.stopChunk();
  }
}

/* Opens the app in a new browser context (fresh localStorage) and skips first-run screens. */
/** Opens the app in a clean browsing session and skips first-run screens. */
export async function openApp({ browser, url, clock, reminder, captureDir, settle, log }) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...(captureDir ? captureSettings(captureDir) : {}),
    ...(clock ? { timezoneId: clock.timeZone, locale: 'en-US' } : {}),
  });
  try {
    await configureContext({ context, url, reminder, captureDir });
    const page = await context.newPage();
    const app = bindApp({ context, page, url, clock, captureDir });
    await app.load();
    // A fresh data dir scans the installed engines on start; wait until Claude Code or Codex is listed.
    await page.waitForFunction(async () => (await window.difm.chat.listAgents()).some((a) => a.available),
      null, { timeout: 90_000, polling: 1000 }).catch((error) => log('  no engine listed yet: ' + error.message));
    await settle({ page });
    return app;
  } catch (error) {
    await context.close();
    throw error;
  }
}

function bindApp({ context, page, url, clock, captureDir }) {
  let crashed = false;
  let clockScript;
  page.on('crash', () => { crashed = true; });
  return {
    page,
    healthy: () => !crashed && !page.isClosed(),
    park: () => parkRenderer({ page, context, origin: new URL(url).origin }),
    async load() {
      if (clock) {
        const cdp = clockScript?.cdp ?? await context.newCDPSession(page);
        if (clockScript) await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: clockScript.identifier });
        const { identifier } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: clock.init });
        clockScript = { cdp, identifier };
      }
      // The first load of a fresh host compiles the renderer through Vite; under load that can take minutes.
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180_000 });
      await page.waitForFunction(() => Boolean(window.difm), null, { timeout: 180_000 });
    },
    close: () => closeApp({ context, page, captureDir }),
    startCaseCapture: captureDir && (async (caseId) => {
      await context.tracing.startChunk({ title: caseId });
      await page.evaluate(({ caseId, label }) => {
        const banner = document.createElement('div');
        banner.style = 'position:fixed;left:0;bottom:0;z-index:2147483647;pointer-events:none;background:#193758;color:white;padding:6px 12px;font:13px system-ui';
        banner.textContent = caseId + ' · ' + label;
        document.body.append(banner);
      }, { caseId, label: cloudLabel });
    }),
    stopCaseCapture: captureDir && ((directory) => context.tracing.stopChunk({ path: path.join(directory, 'playwright-trace.zip') })),
  };
}

async function closeApp({ context, page, captureDir }) {
  if (!captureDir) return context.close();
  try { await context.tracing.stop(); }
  finally { await context.close(); }
  await page.video()?.saveAs(path.join(captureDir, 'main.webm'));
}
