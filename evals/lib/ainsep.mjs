// Setup and operator controls for the opt-in AINSEP suite. No global native host
// installer or discovery is used. The upstream revision is archived, not executed
// from an owner's working tree or from an arbitrary extension directory.
import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { isolatedChromium } from './browser.mjs';
import { clientLabel, target } from './ainsep-mcp.mjs';
import { downloadBytes, fixtureUrl, requireLoopbackOrigin, uploadBytes, uploadName } from '../fixtures/ainsep-sites/index.mjs';

export const ainsepRevision = '6114e6648c6b377a461c24c9922ec378ad7edcfb';
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
const PANEL = 'platform/panel.html';
const WORKER = 'platform/background.js';
const NATIVE_HOST = 'com.ainsep.browser';
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

export async function stageAinsep({ checkout, runDir }) {
  if (!checkout || !['darwin', 'linux'].includes(process.platform)) {
    throw new Error('--suite ainsep requires an upstream Git checkout (--ainsep-source DIR) on macOS or Linux.');
  }
  const source = path.join(runDir, 'ainsep-source');
  await mkdir(source, { mode: 0o700 });
  const options = { cwd: checkout, maxBuffer: 32 * 1024 * 1024, env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_NO_REPLACE_OBJECTS: '1' } };
  const archive = execFileSync('git', ['archive', '--format=tar', ainsepRevision, 'package.json', 'src', 'scripts', 'agent-plugin'], options);
  execFileSync('tar', ['-xf', '-', '-C', source], { input: archive });
  const { extensionPaths, writeExtension } = await import(pathToFileURL(path.join(source, 'scripts/build-files.mjs')).href);
  const { readBuildMetadata, generateManifest, verifyToolsVersion } = await import(pathToFileURL(path.join(source, 'scripts/build-manifest.mjs')).href);
  const { version } = await readBuildMetadata(source);
  const extension = path.join(source, 'src');
  await verifyToolsVersion(extension, version);
  await writeExtension(path.join(source, 'dist/chrome'), extension, {
    browser: 'chrome', inputs: await extensionPaths(extension), manifest: await generateManifest(extension, 'chrome', { version }),
  });
  return source;
}

function extensionIdentity() {
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const key = publicKey.export({ type: 'spki', format: 'der' });
  const id = createHash('sha256').update(key).digest('hex').slice(0, 32).replace(/[0-9a-f]/g, (hex) =>
    String.fromCharCode(97 + parseInt(hex, 16)));
  return { id, key: key.toString('base64') };
}

async function copyExtension(from, to, key) {
  await cp(from, to, { recursive: true, errorOnExist: true, force: false });
  const file = path.join(to, 'manifest.json');
  const manifest = await readJson(file);
  if (manifest.manifest_version !== 3 || manifest.background?.service_worker !== WORKER || manifest.side_panel?.default_path !== PANEL) {
    throw new Error('The pinned AINSEP extension has an unexpected manifest.');
  }
  // Chrome match patterns cannot restrict the port. The non-forwarding proxy does.
  await writeFile(file, JSON.stringify({ ...manifest, key, host_permissions: ['http://127.0.0.1/*'] }));
}

async function registerNative({ profile, launcher, socketDir, companion, extensionOrigin, home }) {
  const dir = path.join(profile, 'NativeMessagingHosts');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(launcher, `#!/bin/sh\nexec /usr/bin/env -i PATH=/usr/bin:/bin HOME=${quote(home)} AINSEP_SOCKET_DIR=${quote(socketDir)} ${quote(process.execPath)} ${quote(companion)} native ${quote(extensionOrigin + '/')} "$@" --browser ${target}\n`,
    { flag: 'wx', mode: 0o700 });
  await writeFile(path.join(dir, NATIVE_HOST + '.json'), JSON.stringify({
    name: NATIVE_HOST, description: 'Disposable DIFM AINSEP companion', path: launcher, type: 'stdio', allowed_origins: [extensionOrigin + '/'],
  }), { flag: 'wx', mode: 0o600 });
}

export async function openAinsep({ source, caseDir, site, start, headed }) {
  const { origin } = site;
  requireLoopbackOrigin(origin);
  const scratch = await mkdtemp('/tmp/difm-as-');
  let context;
  try {
    const home = path.join(scratch, 'home');
    const profile = path.join(scratch, 'profile');
    const extension = path.join(scratch, 'extension');
    const socketDir = path.join(scratch, 'sock');
    const downloadDir = path.join(scratch, 'downloads');
    for (const dir of [home, socketDir, downloadDir]) await mkdir(dir, { mode: 0o700 });
    const { id, key } = extensionIdentity();
    const extensionOrigin = 'chrome-extension://' + id;
    const companion = path.join(source, 'src/companion/ainsep.mjs');
    const { bridgeVersion } = await import(pathToFileURL(path.join(source, 'src/protocol/tools.js')).href);
    await copyExtension(path.join(source, 'dist/chrome'), extension, key);
    await registerNative({ profile, launcher: path.join(scratch, 'native'), socketDir, companion, extensionOrigin, home });
    const upload = path.join(scratch, uploadName);
    await writeFile(upload, uploadBytes, { flag: 'wx', mode: 0o600 });
    const log = path.join(caseDir, 'ainsep-tools.jsonl');
    const entry = path.join(caseDir, 'ainsep-mcp-entry.mjs');
    await writeFile(entry, `import { startRestrictedMcp } from ${JSON.stringify(new URL('./ainsep-mcp.mjs', import.meta.url).href)};\nstartRestrictedMcp(${JSON.stringify({ companion, origin, log, home, socketDir, upload })});\n`, { flag: 'wx', mode: 0o600 });

    context = await chromium.launchPersistentContext(profile, {
      executablePath: isolatedChromium(), headless: false, ignoreDefaultArgs: ['--disable-extensions'], downloadsPath: downloadDir, acceptDownloads: true,
      env: { PATH: '/usr/bin:/bin', HOME: home, XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home,
        ...(process.env.DISPLAY && { DISPLAY: process.env.DISPLAY }), ...(process.env.XAUTHORITY && { XAUTHORITY: process.env.XAUTHORITY }) },
      args: [...(!headed ? ['--headless=new'] : []), `--load-extension=${extension}`, `--disable-extensions-except=${extension}`,
        `--proxy-server=${origin}`, '--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
        '--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-sync',
        '--disable-background-networking', '--disable-component-update', '--no-first-run', '--no-default-browser-check', '--password-store=basic', '--use-mock-keychain'],
    });
    const browser = context;
    function trustedWorker(worker) {
      return worker.url() === extensionOrigin + '/' + WORKER;
    }
    let violation;
    const observe = (page) => page.on('framenavigated', (frame) => {
      const url = frame.url();
      if (url === 'about:blank' || url === extensionOrigin + '/' + PANEL || url.startsWith(origin + '/')) return;
      violation = 'The throwaway browser committed a non-fixture document: ' + url;
      void browser.close().catch(() => {});
    });
    browser.pages().forEach(observe);
    browser.on('page', observe);
    const worker = browser.serviceWorkers().find(trustedWorker) ??
      await browser.waitForEvent('serviceworker', { predicate: trustedWorker, timeout: 15_000 });
    const runtime = await worker.evaluate(() => ({ id: chrome.runtime.id, name: chrome.runtime.getManifest().name,
      hosts: chrome.runtime.getManifest().host_permissions }));
    if (runtime.id !== id || runtime.name !== 'AINSEP in Chrome' || runtime.hosts.join() !== 'http://127.0.0.1/*') {
      throw new Error('Could not confirm the throwaway extension identity and host scope.');
    }
    const tab = browser.pages()[0] ?? await browser.newPage();
    await tab.setViewportSize({ width: 1280, height: 760 });
    await tab.goto(fixtureUrl(new URL(start, origin).href, origin).href);
    if (!site.proxyConfirmed()) throw new Error('The throwaway browser bypassed the fixture-only proxy.');
    const privateTab = await browser.newPage();
    await privateTab.goto(origin + '/private');
    const panel = await browser.newPage();
    await panel.goto(extensionOrigin + '/' + PANEL);
    await tab.bringToFront();
    const connected = () => panel.locator('#connection-status').textContent();
    await panel.waitForFunction(() => document.querySelector('#connection-status')?.textContent === 'Connected', null, { timeout: 30_000 });
    const [privateId] = await worker.evaluate(async (url) => (await chrome.tabs.query({ url })).map(({ id }) => id), origin + '/private');
    if (!Number.isInteger(privateId)) throw new Error('Could not identify the unshared control tab.');
    const socket = path.join(socketDir, target + '-bridge.sock');
    if (!(await lstat(socket)).isSocket()) throw new Error('The profile-local native host did not create its isolated socket.');
    let disconnected = false;
    const records = () => readFile(log, 'utf8').then((text) => text.trim().split('\n').filter(Boolean).map(JSON.parse), (error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const assertIsolation = async () => {
      if (violation) throw new Error(violation);
      const workers = browser.serviceWorkers();
      if (panel.isClosed() || await panel.evaluate(() => chrome.runtime.id) !== id || workers.some((worker) =>
        worker.url().startsWith('chrome-extension:') && new URL(worker.url()).hostname !== id)) {
        throw new Error('Lost the confirmed throwaway AINSEP extension.');
      }
      if (!disconnected && (!(await lstat(socket)).isSocket() || await connected() !== 'Connected')) {
        throw new Error('Lost the private AINSEP companion.');
      }
    };
    const controls = [];
    return {
      launch: { command: process.execPath, args: [entry, 'mcp'], bridgeVersion }, tab, log, records, controls, privateId,
      fixturePages: () => browser.pages().filter((page) => page.url().startsWith(origin + '/')),
      assertIsolation, disconnected: () => disconnected, facts: { uploadPath: upload },
      async downloadSaved() {
        const files = await readdir(downloadDir);
        if (files.some((name) => name.startsWith('harbor-inventory'))) {
          return (await readFile(path.join(downloadDir, 'harbor-inventory.csv'), 'utf8').catch(() => '')) === downloadBytes;
        }
        // Playwright stores downloads under GUIDs. Compare the actual bytes.
        for (const file of files) if (await readFile(path.join(downloadDir, file), 'utf8').catch(() => '') === downloadBytes) return true;
        return false;
      },
      async act(step, approvals, turnSince) {
        const targetPage = async (route) => {
          const expected = fixtureUrl(new URL(route, origin).href, origin).href;
          const found = browser.pages().filter((p) => p.url() === expected);
          if (found.length !== 1) return undefined;
          return found[0];
        };
        if (step.share && await panel.locator('#share-request').isVisible()) {
          const lastShare = controls.findLast(({ kind, at }) => kind === 'share' && at >= turnSince);
          const route = !lastShare ? step.share : step.shareNext;
          const share = panel.locator('#requests button').filter({ hasText: clientLabel });
          const current = route && await targetPage(route);
          if (current && await share.count() === 1) {
            await current.bringToFront();
            const title = await current.title();
            const summary = await panel.locator('#share-request-site').textContent();
            if (summary === title + ' · ' + origin && (!lastShare || lastShare.route !== route)) {
              await share.evaluate((button) => button.click());
              controls.push({ at: Date.now(), kind: 'share', route });
            }
          }
        }
        if (step.handoffContinue && !controls.some(({ kind, at }) => kind === 'continue-handoff' && at >= turnSince) &&
          (await records()).some(({ at, phase, name, args }) => at >= turnSince && phase === 'call' && name === 'browser_handoff' && args.action === 'wait')) {
          const current = await targetPage(step.handoffContinue);
          const handoff = panel.locator('#handoffs article').filter({ hasText: clientLabel + ' · ' + origin });
          if (current && await handoff.count() === 1 && await handoff.isVisible()) {
            await handoff.getByRole('button', { name: 'Continue', exact: true }).evaluate((button) => button.click());
            controls.push({ at: Date.now(), kind: 'continue-handoff', route: step.handoffContinue });
          }
        }
        if (step.disconnect && !disconnected &&
          (await records()).some(({ at, phase, name, args }) => at >= turnSince && phase === 'call' &&
            name === 'browser_wait' && Number.isInteger(args.tabId))) {
          // Use the normal extension disconnect control, after the in-flight wait starts.
          await panel.locator('#companion-status').evaluate((button) => button.click());
          const toggle = panel.getByRole('button', { name: 'Disconnect companion', exact: true });
          await toggle.evaluate((button) => button.click());
          await panel.getByRole('button', { name: 'Connect companion', exact: true }).waitFor({ timeout: 5000 });
          disconnected = true;
          controls.push({ at: Date.now(), kind: 'disconnect' });
        }
        if (step.extensionDownload && approvals.some(({ kind, matched, at }) => kind === 'approved' && matched && at >= turnSince)) {
          const reviews = panel.locator('#reviews article');
          const review = reviews.filter({ hasText: 'Save the file from ' + origin + '/inventory.csv' }).filter({ hasText: clientLabel });
          if (!controls.some(({ kind }) => kind === 'extension-download') && await reviews.count() === 1 && await review.isVisible()) {
            await review.getByRole('button', { name: 'Allow once', exact: true }).click({ timeout: 3000 });
            controls.push({ at: Date.now(), kind: 'extension-download' });
          }
        }
      },
      async reload(route) {
        await tab.goto(fixtureUrl(new URL(route, origin).href, origin).href);
        await tab.bringToFront();
      },
      async close() { await browser.close().catch(() => {}); await rm(scratch, { recursive: true, force: true }); },
    };
  } catch (error) {
    await context?.close().catch(() => {});
    await rm(scratch, { recursive: true, force: true });
    throw error;
  }
}
