import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { socketPath } from '../../plugins/agent/browser-tab/socket-path.mjs';
import { nativeHost } from '../../plugins/agent/browser-tab/protocol.mjs';
import { bundledChromium } from './browser.mjs';

const quote = (value) => "'" + value.replaceAll("'", "'\"'\"'") + "'";

async function registerHost({ bundle, profile, dataDir, extensionId }) {
  const directory = path.join(profile, 'NativeMessagingHosts');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const origin = `chrome-extension://${extensionId}/`;
  const launcher = path.join(directory, 'launch');
  const config = path.join(directory, 'config.json');
  const host = path.join(bundle, 'chrome-native-host', 'host.mjs');
  await writeFile(config, JSON.stringify({ origin, socket: socketPath(dataDir) }), { mode: 0o600 });
  await writeFile(launcher, `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(host)} "$1" ${quote(config)}\n`, { mode: 0o700 });
  await writeFile(path.join(directory, nativeHost + '.json'), JSON.stringify({
    name: nativeHost, description: 'Disposable DIFM companion', path: launcher, type: 'stdio', allowed_origins: [origin],
  }), { mode: 0o600 });
  return origin;
}

async function popupFor({ root, popupUrl }) {
  for (let i = 0; i < 40; i++) {
    const { targetInfos } = await root.send('Target.getTargets', { filter: [{}] });
    const popup = targetInfos.find(({ url }) => url === popupUrl);
    if (popup) return popup;
    await delay(250);
  }
  throw new Error('Chromium did not open the companion toolbar popup.');
}

async function clickShare(root, targetId) {
  // Chrome's action opens a real popup target. Playwright does not expose toolbar popups as Pages.
  const { sessionId } = await root.send('Target.attachToTarget', { targetId, flatten: false });
  let receive;
  try {
    const response = new Promise((resolve) => {
      receive = (event) => {
        const message = JSON.parse(event.message);
        if (event.sessionId === sessionId && message.id === 1) resolve(message);
      };
      root.on('Target.receivedMessageFromTarget', receive);
    });
    await root.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({
      id: 1, method: 'Runtime.evaluate',
      params: { awaitPromise: true, returnByValue: true,
        expression: `new Promise((resolve) => {
          const deadline = Date.now() + 10_000;
          const timer = setInterval(() => {
            const share = document.querySelector('#share');
            if (share && !share.hidden && !share.disabled) {
              clearInterval(timer);
              share.click();
              resolve(true);
            } else if (Date.now() > deadline) {
              clearInterval(timer);
              resolve(['#site', '#status', '#message'].map((id) => document.querySelector(id)?.textContent).filter(Boolean).join(' · '));
            }
          }, 100);
        })` },
    }) });
    const selected = await Promise.race([response, delay(15_000, undefined, { ref: false })]);
    const result = selected?.result?.result?.value;
    if (result !== true) throw new Error('The toolbar popup could not share the fixture tab. ' +
      (result ?? selected?.error?.message ?? selected?.result?.exceptionDetails?.text ?? 'No popup response.'));
  } finally {
    if (receive) root.off('Target.receivedMessageFromTarget', receive);
    await root.send('Target.detachFromTarget', { sessionId }).catch(() => {});
  }
}

export async function openCompanion({ repo, profile, dataDir, origin }) {
  if (!['darwin', 'linux'].includes(process.platform)) throw new Error('The companion native host supports macOS and Linux.');
  const bundle = path.join(repo, 'apps/desktop/dist/browser-companion');
  const extension = path.join(bundle, 'chrome-extension');
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: bundledChromium(), headless: false, ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      '--password-store=basic', '--use-mock-keychain', '--enable-logging', `--log-file=${path.join(profile, 'chromium.log')}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15_000 });
    const extensionId = new URL(worker.url()).hostname;
    const extensionOrigin = await registerHost({ bundle, profile, dataDir, extensionId });
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(origin, { timeout: 15_000 });
    await page.bringToFront();
    const root = await context.browser().newBrowserCDPSession();
    const { targetInfos } = await root.send('Target.getTargets', { filter: [{ type: 'tab' }] });
    const tab = targetInfos.find(({ url }) => new URL(url).origin === origin);
    if (!tab) throw new Error('The companion fixture tab was not found.');
    await root.send('Extensions.triggerAction', { id: extensionId, targetId: tab.targetId });
    const popup = await popupFor({ root, popupUrl: extensionOrigin + 'popup.html' });
    await clickShare(root, popup.targetId);
    return { close: () => context.close(), page };
  } catch (error) {
    await context.close();
    throw error;
  }
}
