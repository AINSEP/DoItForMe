import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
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

export async function openCompanion({ repo, profile, dataDir, origin }) {
  if (!['darwin', 'linux'].includes(process.platform)) throw new Error('The companion native host supports macOS and Linux.');
  const bundle = path.join(repo, 'apps/desktop/dist/browser-companion');
  const extension = path.join(bundle, 'chrome-extension');
  // Select the full bundled executable and set new headless explicitly for extension support.
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: bundledChromium(), headless: false, ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--headless=new', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      '--password-store=basic', '--use-mock-keychain', '--enable-logging', `--log-file=${path.join(profile, 'chromium.log')}`],
  });
  try {
    await context.route(/^https?:/iu, (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15_000 });
    const extensionId = new URL(worker.url()).hostname;
    const extensionOrigin = await registerHost({ bundle, profile, dataDir, extensionId });
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(origin, { timeout: 15_000 });
    // Headless Chrome can open the toolbar popup but gives its request the popup window
    // as currentWindow. Load the same extension UI in a background tab in the fixture window.
    const popup = await context.newPage();
    await popup.goto(extensionOrigin + 'popup.html', { timeout: 15_000 });
    await page.bringToFront();
    const root = await context.browser().newBrowserCDPSession();
    const { targetInfos } = await root.send('Target.getTargets', { filter: [{ type: 'tab' }] });
    const tab = targetInfos.find(({ url }) => new URL(url).origin === origin);
    if (!tab) throw new Error('The companion fixture tab was not found.');
    await root.send('Extensions.triggerAction', { id: extensionId, targetId: tab.targetId });
    await popup.locator('#share').waitFor({ state: 'visible', timeout: 10_000 }).catch(async (error) => {
      throw new Error('The extension could not see the fixture tab. ' + await popup.locator('body').innerText(), { cause: error });
    });
    // A Playwright click would activate the popup tab. The real Chrome action above granted activeTab.
    await popup.locator('#share').evaluate((button) => button.click());
    return { close: () => context.close(), page, shareStatus: () => popup.locator('body').innerText() };
  } catch (error) {
    await context.close();
    throw error;
  }
}
