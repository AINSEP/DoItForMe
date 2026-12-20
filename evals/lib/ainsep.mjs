import { catalogCleanupFailure } from './failure.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { resolveChromiumExecutable } from './browser.mjs';
import { fixtureURL } from './ainsep-mcp.mjs';
import { captureSettings, finishCapture, startCapture } from './demo/cloud.mjs';
import { uploadBytes } from './ainsep-sites/pages.mjs';

export const defaultAinsepRepo = '/Users/la/Programming/AINSEP in Browsers';
const quote = (value) => "'" + value.replaceAll("'", "'\"'\"'") + "'";
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));

export async function buildAinsep({ directory = defaultAinsepRepo, executable: requestedExecutable, log }) {
  if (!['darwin', 'linux'].includes(process.platform)) throw new Error('AINSEP native messaging requires macOS or Linux.');
  const repo = await realpath(directory);
  if ((await json(path.join(repo, 'package.json'))).name !== 'ainsep-in-browsers') throw new Error('Choose the AINSEP in Browsers source checkout.');
  const executable = await realpath(resolveChromiumExecutable(requestedExecutable));
  const product = execFileSync(executable, ['--version'], { encoding: 'utf8', timeout: 10_000 }).trim();
  const browser = /^Google Chrome for Testing\b/u.test(product) ? 'chrome-for-testing' : /^Chromium\b/u.test(product) ? 'chromium' : null;
  if (!browser || executable.includes('/Google Chrome.app/')) throw new Error('Refusing anything other than Chrome for Testing or Chromium.');
  log(`Building AINSEP in ${repo} with npm run build:dev`);
  execFileSync('npm', ['run', 'build:dev'], { cwd: repo, stdio: 'inherit', timeout: 300_000 });
  const output = path.join(repo, 'dist', 'chrome');
  if (await realpath(output) !== output) throw new Error('Refusing an AINSEP extension outside the built dist/chrome directory.');
  const manifest = await json(path.join(output, 'manifest.json'));
  if (manifest.name !== 'AINSEP in Chrome' || manifest.manifest_version !== 3 || !manifest.key ||
    manifest.background?.service_worker !== 'platform/background.js' || manifest.side_panel?.default_path !== 'platform/panel.html') {
    throw new Error('The AINSEP dev build did not produce the expected Chrome extension.');
  }
  const hash = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32);
  const id = [...hash].map((digit) => String.fromCharCode(97 + parseInt(digit, 16))).join('');
  return { repo, output, manifest, id, executable, browser };
}

// Resolve only these specific upstream modules, after validating the checkout.
async function upstreamFile({ repo }, file) {
  const target = path.join(repo, file);
  if (await realpath(target) !== target) throw new Error('Refusing a linked AINSEP companion module.');
  return pathToFileURL(target).href;
}

async function registerNative({ build, profile, home, sockets }) {
  const [setup, versions] = await Promise.all([
    upstreamFile(build, 'src/companion/install.mjs'), upstreamFile(build, 'src/protocol/tools.js'),
  ]);
  const input = { id: build.id, entry: path.join(build.repo, 'src/companion/ainsep.mjs'), browser: build.browser,
    manifest: build.manifest.version, profile, home, sockets, node: await realpath(process.execPath) };
  const script = `
    import { readFileSync } from 'node:fs';
    import path from 'node:path';
    import { installPlan, registerBrowser } from ${JSON.stringify(setup)};
    import { bridgeVersion, ainsepVersion } from ${JSON.stringify(versions)};
    const { id, entry, browser, manifest, profile, home, sockets, node } = JSON.parse(readFileSync(0, 'utf8'));
    if (manifest !== ainsepVersion || bridgeVersion < 14) throw new Error('The AINSEP extension and native companion are incompatible.');
    const plan = installPlan({ extensionId: id, entry, browser, userDataDir: profile, home, node });
    if (path.dirname(plan.manifest) !== path.join(profile, 'NativeMessagingHosts') ||
      !plan.launcher.startsWith(home + path.sep) || !plan.discovery.startsWith(home + path.sep)) {
      throw new Error('Refusing a native host registration outside the disposable profile and home.');
    }
    await registerBrowser({ ...plan, script: plan.script.replace(
      ${JSON.stringify('\nexec ')}, ${JSON.stringify('\nexport AINSEP_SOCKET_DIR=' + quote(sockets) + '\nexec ')}
    ) });
    process.stdout.write(readFileSync(plan.discovery));
  `;
  return JSON.parse(execFileSync(input.node, ['--input-type=module', '-e', script], {
    input: JSON.stringify(input), cwd: build.repo, encoding: 'utf8', timeout: 15_000,
  }));
}

async function register({ build, root, profile, home, sockets, upload, origin, audit, demo }) {
  const [discovery, mcp, wire, node] = await Promise.all([
    registerNative({ build, profile, home, sockets }),
    upstreamFile(build, 'src/companion/mcp.mjs'), upstreamFile(build, 'src/companion/wire.mjs'), realpath(process.execPath),
  ]);
  const entry = path.join(root, 'mcp.mjs');
  const config = { browser: build.browser, origin, sockets, upload, audit, demo };
  await writeFile(entry, `import { serveFixtureMcp } from ${JSON.stringify(new URL('./ainsep-mcp.mjs', import.meta.url).href)};\n` +
    `import { serveMcp } from ${JSON.stringify(mcp)};\nimport { encodeMessage, readMessages } from ${JSON.stringify(wire)};\n` +
    `if (process.argv.length !== 3 || process.argv[2] !== 'mcp') throw new Error('Expected eval MCP mode');\n` +
    `await serveFixtureMcp(${JSON.stringify(config)}, { serveMcp, encodeMessage, readMessages });\n`, { flag: 'wx', mode: 0o600 });
  await writeFile(path.join(root, 'companion.json'), JSON.stringify({ ...discovery, node, entry }), { flag: 'wx', mode: 0o600 });
}

async function until(fn, label, timeout = 12_000) {
  for (const deadline = Date.now() + timeout; Date.now() < deadline;) {
    const value = await fn();
    if (value) return value;
    await delay(150);
  }
  throw new Error('Could not verify ' + label + '.');
}

export async function readAinsepAudit(file) {
  const raw = await readFile(file, 'utf8').catch((error) => { if (error.code === 'ENOENT') return ''; throw error; });
  return raw.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

export async function openAinsep({ build, site, c, caseDir, headed, captureDir, log }) {
  if (!fixtureURL(site.origin, site.origin) || new URL(site.origin).hostname !== 'localhost' ||
    site.proxy !== site.origin.replace('localhost', '127.0.0.1')) throw new Error('Expected the runner-owned localhost fixture proxy.');
  const root = await realpath(await mkdtemp('/tmp/difm-as-'));
  const profile = path.join(root, 'profile');
  const extension = path.join(root, 'extension');
  const home = path.join(root, 'home');
  const sockets = path.join(root, 's');
  const downloads = path.join(root, 'downloads');
  const audit = path.join(caseDir, 'ainsep-audit.jsonl');
  const upload = path.join(root, 'fixture-upload.txt');
  const { id, manifest } = build;
  const extensionOrigin = `chrome-extension://${id}`;
  const panelUrl = `${extensionOrigin}/${manifest.side_panel.default_path}`;
  const workerUrl = `${extensionOrigin}/${manifest.background.service_worker}`;
  let context, panel;
  const close = async () => {
    try {
      if (captureDir && context) await finishCapture({ context, page: panel, dir: captureDir });
      else await context?.close();
    }
    finally { await rm(root, { recursive: true, force: true }); }
  };
  try {
    await Promise.all([profile, home, sockets, downloads].map((dir) => mkdir(dir, { mode: 0o700 })));
    await writeFile(upload, uploadBytes, { flag: 'wx', mode: 0o600 });
    await cp(build.output, extension, { recursive: true, filter: async (file) => await realpath(file) === file });
    await register({ build, root, profile, home, sockets, upload, origin: site.origin, audit, demo: Boolean(site.facts.availability) });
    // Select the full bundled executable and set new headless explicitly for extension support.
    context = await chromium.launchPersistentContext(profile, {
      ...(captureDir ? captureSettings(captureDir) : {}), executablePath: build.executable, headless: false, downloadsPath: downloads, ignoreDefaultArgs: ['--disable-extensions'],
      env: { PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, HOME: home, XDG_CONFIG_HOME: home, XDG_DATA_HOME: home, TMPDIR: root },
      args: [...(headed ? [] : ['--headless=new']), '--enable-unsafe-extension-debugging', '--disable-background-networking',
        '--disable-component-update', '--disable-sync', '--disable-default-apps', '--no-first-run', '--no-default-browser-check',
        '--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--password-store=basic', '--use-mock-keychain',
        `--proxy-server=${site.proxy}`, '--proxy-bypass-list=<-loopback>',
        // Chromium resolves the proxy endpoint through these rules too, even for an IP literal.
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    });
    if (captureDir) await startCapture(context);
    const cdp = await context.browser().newBrowserCDPSession();
    const loaded = await cdp.send('Extensions.loadUnpacked', { path: extension });
    if (loaded.id !== id) throw new Error('Chrome loaded a different extension ID than the dev build key identifies.');
    const verifyExtension = async () => {
      const { extensions } = await cdp.send('Extensions.getExtensions');
      const installed = extensions.find((item) => item.id === id);
      if (extensions.length !== 1 || !installed?.enabled || installed.version !== manifest.version ||
        installed.name !== manifest.name || await realpath(installed.path) !== extension) {
        throw new Error('Refusing an unverified unpacked AINSEP extension.');
      }
      const workers = context.serviceWorkers();
      if (workers.some((worker) => worker.url() !== workerUrl)) throw new Error('Unexpected service worker in the AINSEP profile.');
    };
    await verifyExtension();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    const first = context.pages()[0] ?? await context.newPage();
    const denied = await first.goto(site.proxy + '/__proxy-denied', { timeout: 10_000 });
    if (denied?.status() !== 403 || !site.blocked.some(({ absolute, probe }) => absolute && probe)) throw new Error('Chrome did not prove the deny-by-default fixture proxy was active.');
    await first.goto(site.origin + '/__proxy-allowed', { timeout: 10_000 });
    if (!site.records.some(({ route }) => route === '/__proxy-allowed')) throw new Error('Chrome did not reach the fixture through the proxy.');
    await first.close();

    // The former DIFM toolbar companion had this window-focus constraint. AINSEP now loads its side panel in a tab.
    /* Headless Chrome can open the toolbar popup but gives its request the popup window
       as currentWindow. Load the same extension UI in a background tab in the fixture window. */
    panel = await context.newPage();
    await panel.goto(panelUrl, { timeout: 15_000 });
    const connection = () => panel.locator('#connection-status').textContent();
    await until(async () => await connection() === 'Connected', 'AINSEP native messaging in the disposable profile', 30_000);
    const localPage = (route) => context.pages().find((page) => page.url() === new URL(route, site.origin).href);
    const openPage = async (route) => {
      const url = new URL(route, site.origin).href;
      if (!fixtureURL(url, site.origin)) throw new Error('Site setup must stay on the fixture origin.');
      const page = await context.newPage();
      await page.goto(url, { timeout: 15_000 });
      return page;
    };
    for (const route of c.ainsepTabs ?? []) await openPage(route);
    const auditRows = () => readAinsepAudit(audit);
    const control = (operation, route, extra) => appendFileSync(audit, JSON.stringify({ at: Date.now(), operation, route,
      outcome: 'completed', ...extra }) + '\n', { mode: 0o600 });
    let connected = true;
    const assertIsolated = async () => {
      await verifyExtension();
      if (panel.url() !== panelUrl || context.pages().some((page) => page !== panel && !fixtureURL(page.url(), site.origin))) {
        throw new Error('Refusing a non-fixture tab in the AINSEP profile.');
      }
      if (await connection() !== (connected ? 'Connected' : 'Disconnected')) throw new Error('AINSEP companion is not in the expected connection state.');
      if (site.blocked.some(({ probe }) => !probe)) throw new Error('Chrome attempted a non-fixture origin. The proxy denied the request.');
    };
    const activate = async (route) => {
      if (!fixtureURL(new URL(route, site.origin).href, site.origin)) throw new Error('Refusing to activate a non-fixture tab.');
      const page = localPage(route);
      if (!page) throw new Error('No exact fixture page for the scripted user action: ' + route);
      const title = await page.title();
      const tabId = await panel.evaluate(async (url) => {
        const tabs = (await chrome.tabs.query({})).filter((tab) => tab.url === url);
        if (tabs.length !== 1) return null;
        await chrome.tabs.update(tabs[0].id, { active: true });
        return tabs[0].id;
      }, page.url());
      if (!tabId) throw new Error('Could not uniquely identify the fixture tab in the extension.');
      await until(async () => await panel.locator('#tab-title').textContent() === title &&
        await panel.locator('#tab-origin').textContent() === site.origin, 'the exact active fixture tab in the AINSEP panel');
      return { page, tabId };
    };
    const panelClick = async (locator) => {
      // In the former toolbar flow, changing tab focus would lose the effect of the browser action.
      /* A Playwright click would activate the popup tab. The real Chrome action above granted activeTab. */
      // This is the real panel UI running in a tab. Keep the fixture tab active as the
      // docked panel normally would. Calling the control avoids activating the panel tab.
      if (await locator.count() !== 1 || !await locator.isEnabled()) throw new Error('The expected AINSEP panel control is unavailable.');
      await locator.evaluate((button) => button.click());
    };
    const setConnected = async (enable) => {
      const button = panel.locator('#connect');
      if (!(await button.textContent()).includes(enable ? 'Connect companion' : 'Disconnect companion')) {
        throw new Error('The AINSEP companion control does not match the scripted connection change.');
      }
      await panelClick(button);
      await until(async () => await connection() === (enable ? 'Connected' : 'Disconnected'), 'the scripted native connection change', 30_000);
      connected = enable;
      control(enable ? 'user.connect' : 'user.disconnect');
    };
    const duringTurn = async ({ step, since, done }) => {
      const action = (step.ainsepActions ?? [])[done];
      if (await panel.locator('#reviews article').count()) throw new Error('Unexpected AINSEP native approval. No decision was sent.');
      if (!action) return false;
      const rows = (await auditRows()).filter((row) => row.at >= since);
      const previous = done ? rows.findLastIndex(({ operation }) => operation.startsWith('user.')) : -1;
      if (!rows.slice(previous + 1).some((row) => row.operation === action.after && row.outcome === 'completed' &&
        (!action.receiptRoute || row.route === action.receiptRoute))) return false;
      if (action.do === 'disconnect') { await setConnected(false); return true; }
      const { page, tabId } = await activate(action.route);
      if (action.do === 'share') {
        const request = panel.locator('#requests button');
        if (await request.count() !== 1 || !await request.isEnabled()) return false;
        if (await panel.locator('#tab-badge').textContent() !== 'Unshared') throw new Error('The requested fixture was already shared.');
        await panelClick(request);
        await until(async () => await panel.locator('#tab-badge').textContent() !== 'Unshared', 'the real AINSEP tab share');
      } else if (action.do === 'release') {
        await panelClick(panel.locator('#release'));
        await until(async () => await panel.locator('#tab-badge').textContent() === 'Unshared', 'the real AINSEP release');
      } else if (action.do === 'resume') {
        const button = panel.locator('#handoffs').getByRole('button', { name: 'Continue', exact: true });
        if (!await button.count()) return false;
        await panelClick(button);
        await until(async () => !await button.count(), 'the real AINSEP handoff resume');
      } else if (action.do === 'replace') {
        const url = new URL(action.to, site.origin).href;
        if (!fixtureURL(url, site.origin)) throw new Error('Refusing a replacement page outside the fixture.');
        await page.goto(url, { timeout: 15_000 });
      } else {
        throw new Error('Unknown scripted AINSEP action: ' + action.do);
      }
      control('user.' + action.do, action.route, { tabId });
      return true;
    };
    const demoTabId = (route) => panel.evaluate(async (url) => {
      const tabs = (await chrome.tabs.query({})).filter((tab) => tab.url === url);
      return tabs.length === 1 ? tabs[0].id : null;
    }, new URL(route, site.origin).href);
    const revokeDemoGrant = async () => {
      const { tabId } = await activate('/share');
      await panelClick(panel.locator('#release'));
      await until(async () => await panel.locator('#tab-badge').textContent() === 'Unshared', 'the demo grant revocation');
      control('user.release', '/share', { tabId });
      return tabId;
    };
    const reset = async (routes) => {
      if (!connected) throw new Error('AINSEP companion was disconnected.');
      if (await panel.locator('#reviews article, #requests button, #handoffs button').count()) {
        throw new Error('AINSEP companion has pending reviews, requests or handoffs.');
      }
      for (const page of context.pages()) if (page !== panel) await page.close();
      const session = await context.newCDPSession(panel);
      try { await session.send('Storage.clearDataForOrigin', { origin: site.origin, storageTypes: 'all' }); }
      finally { await session.detach(); }
      for (const file of await readdir(downloads)) await rm(path.join(downloads, file), { recursive: true, force: true });
      await rm(audit, { force: true });
      site.reset();
      for (const route of routes ?? []) await openPage(route);
      site.records.length = 0;
      await assertIsolated();
    };
    await assertIsolated();
    log(`  verified AINSEP ${manifest.version} in ${build.browser} on ${site.origin}`);
    return { close, root, downloads, browser: build.browser, isConnected: () => connected, assertIsolated, duringTurn, setConnected, auditRows, demoTabId, revokeDemoGrant,
      pages: () => context.pages().filter((page) => page !== panel), reset, upload };
  } catch (error) {
    await close().catch((cleanupError) => log(catalogCleanupFailure('close the isolated AINSEP profile', cleanupError)));
    throw error;
  }
}
