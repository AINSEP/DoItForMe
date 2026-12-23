import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { navigationDecision, webUrl, maxScreenshotBase64 } from './protocol.mjs';
import { builtInDocument } from './playwright-document.mjs';

const unavailable = (instruction) => ({ status: 'unavailable', instruction });
const handoff = (reason, destination) => ({ status: 'human_action_required', reason,
  ...(destination ? { destination: destination.origin + destination.pathname } : {}),
  instruction: 'The built-in browser stopped. Ask the user to open the site and finish the protected step themselves. Do not switch browsers in this turn.' });

function documentSource() {
  return [new URL('./protocol.mjs', import.meta.url), new URL('./login-document.js', import.meta.url), new URL('./document-policy.js', import.meta.url)]
    .map((file) => readFileSync(file, 'utf8').replace(/^export /gmu, '')).join('\n')
    + '\nreturn (' + builtInDocument.toString() + ')(createDocumentPolicy);';
}

async function inspectDocument({ cdp, source }, command, input, approved) {
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'difm-playwright' });
  const args = JSON.stringify([command, input, approved]);
  const expression = `(globalThis.difmDocument ??= (() => { ${source} })())(...${args})`;
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', { expression, contextId: executionContextId, returnByValue: true });
  if (exceptionDetails || !result.value) throw new Error('Built-in browser document inspection failed.');
  return result.value;
}

async function screenshot(session) {
  const { page } = session;
  const url = page.url();
  const data = await page.screenshot({ type: 'jpeg', quality: 55, timeout: 10_000, animations: 'disabled',
    style: 'input, textarea, select, [contenteditable], [role="textbox"], iframe, frame, object, embed, canvas, video, svg { visibility: hidden !important }' });
  const checked = await inspectDocument(session, 'tab.screenshot', {});
  if (checked.reason) return checked;
  const base64 = data.toString('base64');
  if (url !== page.url() || base64.length > maxScreenshotBase64) return unavailable('The page changed or the capture was too large. Use tab.snapshot.');
  return { content: [{ type: 'text', text: 'Untrusted Do It For Me built-in browser capture.' },
    { type: 'image', mimeType: 'image/jpeg', data: base64 }] };
}

async function executeDocument(session, command, input, { signal, approveSubmission }) {
  if (command === 'tab.wait_for' && input.state === 'resumed') return unavailable('The built-in browser cannot resume a human handoff.');
  const end = Date.now() + (input.timeoutMs ?? 5000);
  let result;
  do {
    result = await inspectDocument(session, command, input);
    if (command !== 'tab.wait_for' || result.matched !== false || Date.now() >= end) break;
    await delay(200, undefined, { signal });
  } while (true);
  if (command === 'tab.submit' && result.status === 'ready') {
    if (!await approveSubmission?.(result)) return { status: 'declined' };
    signal.throwIfAborted();
    return inspectDocument(session, command, input, result);
  }
  if (result.status === 'capture') return screenshot(session);
  if (command === 'tab.snapshot' && result.status === 'ok') return { ...result, source: 'Untrusted Do It For Me built-in browser page content' };
  return result;
}

async function navigate(session, url, unshareableOrigin) {
  const reason = navigationDecision(url.href, url.origin) || (url.origin === unshareableOrigin ? 'navigation' : undefined);
  if (reason) return { reason };
  const response = await session.page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 15_000 });
  const final = webUrl(session.page.url());
  if (!final || final.origin === unshareableOrigin || final.origin !== url.origin) return { reason: 'navigation' };
  const checked = await inspectDocument(session, 'tab.snapshot', {});
  if (checked.reason) return checked;
  return { status: 'navigated', url: final.origin + final.pathname, ...(response ? { httpStatus: response.status() } : {}) };
}

async function open(launch) {
  // Playwright creates and removes its own temporary Chromium profile. No persistent context, CDP attach, or Chrome channel.
  const browser = await launch();
  try {
    const context = await browser.newContext({ acceptDownloads: false, serviceWorkers: 'block' });
    const page = await context.newPage();
    return { browser, page, cdp: await context.newCDPSession(page), source: documentSource() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export function bindPlaywrightBrowser({ launch, unshareableOrigin, onError }) {
  const sessions = new Map();
  const close = (session) => session.closing ??= session.opened.then(({ browser }) => browser.close(), (error) => onError(error));
  async function closeTurn(runId) {
    const session = sessions.get(runId);
    if (session) {
      try { await close(session); }
      finally { sessions.delete(runId); }
    }
  }

  async function run(runId, operation, step) {
    const { input, signal } = step;
    signal.throwIfAborted();
    const target = operation === 'navigate' ? webUrl(input.url) : null;
    if (operation === 'navigate' && (!target || target.origin === unshareableOrigin)) {
      return unavailable('Open an HTTP(S) website other than the Do It For Me app.');
    }
    let session = sessions.get(runId);
    if (!session) {
      if (!target) return unavailable('Open a website with tab.navigate first.');
      session = { opened: open(launch), busy: false };
      sessions.set(runId, session);
    }
    if (session.closing || session.busy) return unavailable(session.closing ? 'The built-in browser stopped for this turn.' : 'A browser operation is already in progress.');
    session.busy = true;
    const stop = () => { void close(session).catch(onError); };
    signal.addEventListener('abort', stop, { once: true });
    try {
      const opened = await session.opened;
      signal.throwIfAborted();
      let result = target && opened.page.url() === 'about:blank'
        ? await navigate(opened, target, unshareableOrigin)
        : await executeDocument(opened, `tab.${operation}`, input, step);
      if (result.status === 'navigate') result = await navigate(opened, new URL(result.url), unshareableOrigin);
      if (!result.reason) return result;
      const destination = target ?? webUrl(opened.page.url());
      await close(session);
      return handoff(result.reason, destination);
    } catch (error) {
      signal.throwIfAborted();
      onError(error);
      await close(session).catch(onError);
      return unavailable('The built-in browser could not complete the operation. It stopped for this turn.');
    } finally {
      signal.removeEventListener('abort', stop);
      session.busy = false;
    }
  }
  return { run, closeTurn, close: () => Promise.all([...sessions.keys()].map(closeTurn)) };
}
