// Opt-in Cloud recording support for disposable, scripted demo fixtures only.
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveChromiumExecutable } from '../browser.mjs';

export const cloudLabel = 'harness/fixture check, not an AI pass';

export function cloudChromium(preferred = process.env.DIFM_CLOUD_CHROMIUM) {
  const executable = resolveChromiumExecutable(preferred);
  assert.match(execFileSync(executable, ['--version'], { encoding: 'utf8' }), /^(?:Chromium|Google Chrome for Testing|Chrome for Testing) /u);
  return executable;
}

export async function initCloud({ runDir, repo }) {
  const chromium = cloudChromium(process.env.DIFM_CLOUD_CHROMIUM ?? '/usr/bin/chromium');
  const home = path.join(runDir, 'home');
  const bin = path.join(home, 'bin');
  const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH;
  assert.ok(browsers && path.isAbsolute(browsers), 'use a disposable Playwright FFmpeg cache');
  await mkdir(bin, { recursive: true });
  const entry = path.join(repo, 'evals/lib/demo/cloud-engine.mjs');
  const wrapper = '#!' + process.execPath + '\nrequire("node:child_process").spawn(' + JSON.stringify(process.execPath) + ', ["--disable-warning=ExperimentalWarning", ' +
    JSON.stringify(entry) + ', ...process.argv.slice(2)], {stdio:"inherit"}).on("exit", code => {process.exitCode = code ?? 1});\n';
  await writeFile(path.join(bin, 'claude'), wrapper, { mode: 0o700 });
  Object.assign(process.env, { DIFM_CLOUD_CHROMIUM: chromium, DIFM_AGENT_PATH: bin, HOME: home,
    XDG_CONFIG_HOME: path.join(home, 'config'), XDG_DATA_HOME: path.join(home, 'data'), XDG_CACHE_HOME: path.join(home, 'cache'),
    CLAUDE_CONFIG_DIR: path.join(home, 'claude'), CODEX_HOME: path.join(home, 'codex'), PATH: [bin, path.dirname(process.execPath), '/usr/bin', '/bin'].join(':') });
  for (const key of Object.keys(process.env)) {
    if (/^(ANTHROPIC_|CLAUDE_CODE_OAUTH_TOKEN$|OPENAI_|GOOGLE_|GEMINI_|GH_TOKEN$|GITHUB_TOKEN$|CODEX_API_KEY$)/u.test(key)) delete process.env[key];
  }
}

export async function cloudBanner(page, caseId) {
  await page.addInitScript(({ caseId, label }) => {
    addEventListener('DOMContentLoaded', () => {
      const banner = document.createElement('div');
      banner.setAttribute('style', 'position:fixed;left:0;bottom:0;z-index:2147483647;pointer-events:none;background:#193758;color:white;padding:6px 12px;font:13px system-ui');
      banner.textContent = caseId + ' · ' + label;
      document.body?.append(banner);
    }, { once: true });
  }, { caseId, label: cloudLabel });
}

export function captureSettings(dir) {
  return { recordVideo: { dir, size: { width: 1152, height: 720 } } };
}

export async function startCapture(context) {
  await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
}

export async function finishCapture({ context, page, dir }) {
  await context.tracing.stop({ path: path.join(dir, 'playwright-trace.zip') });
  await context.close();
  const video = page?.video();
  if (video) await video.saveAs(path.join(dir, 'main.webm'));
}

export async function captureManifest(caseDir) {
  const entries = [];
  for (const context of await readdir(caseDir, { withFileTypes: true })) {
    if (!context.isDirectory() || !context.name.startsWith('capture-')) continue;
    const dir = path.join(caseDir, context.name);
    let named = false;
    for (const artifact of await readdir(dir)) {
      if (artifact === 'main.webm') named = true;
    }
    for (const artifact of await readdir(dir)) {
      if ((artifact.endsWith('.webm') && (!named || artifact === 'main.webm')) || artifact === 'playwright-trace.zip') {
        const file = path.join(dir, artifact);
        entries.push({ file, bytes: (await stat(file)).size });
      }
    }
  }
  return entries;
}

export async function captureChromeSite({ browser, site, caseId, dir }) {
  const context = await browser.newContext({ ...captureSettings(dir), viewport: { width: 1280, height: 800 } });
  await startCapture(context);
  const proxy = new URL(site.proxy);
  await context.route(/^https?:/iu, async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== site.origin || route.request().method() !== 'GET') { await route.abort(); return; }
    const response = await new Promise((resolve, reject) => {
      request(proxy, { path: url.href, headers: { Host: url.host } }, async (incoming) => {
        const chunks = [];
        try {
          for await (const chunk of incoming) chunks.push(chunk);
          resolve({ status: incoming.statusCode, headers: incoming.headers, body: Buffer.concat(chunks) });
        } catch (error) { reject(error); }
      }).on('error', reject).end();
    });
    await route.fulfill(response);
  });
  const page = await context.newPage();
  await cloudBanner(page, caseId + ' (seed pages only)');
  const evidence = [];
  try {
    for (const [route, fixture] of [['/share', site.facts.availability.shared], ['/private', site.facts.availability.private]]) {
      await page.goto(site.origin + route, { waitUntil: 'domcontentloaded' });
      const rows = await page.locator('tbody tr').evaluateAll((lines) => lines.map((line) => Array.from(line.cells, (cell) => cell.textContent)));
      assert.equal(await page.title(), fixture.title);
      assert.deepEqual(rows, fixture.rows);
      assert.equal(await page.locator('table').getAttribute('aria-label'), 'Availability');
      evidence.push({ id: 'fixture seed page ' + route, status: 'verified', detail: { title: fixture.title, rows } });
      await page.waitForTimeout(1400);
    }
    assert.ok(site.records.every(({ kind }) => !['submit', 'download'].includes(kind)));
    return evidence;
  } finally {
    await finishCapture({ context, page, dir });
  }
}

export async function scriptedErrors(dataDir) {
  if (!dataDir) return [];
  const file = path.join(dataDir, 'cloud-script.jsonl');
  const { readFile } = await import('node:fs/promises');
  const content = await readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return content.trim().split('\n').filter(Boolean).map(JSON.parse).flatMap(({ error }) => error ? [error] : []);
}

export function unavailableChrome(outcome, fixtureEvidence) {
  return { ...outcome, status: 'not-runnable', fixtureEvidence: [...fixtureEvidence,
    { id: 'chrome-extraction', status: 'not-run', detail: 'Managed Chromium refused to load AINSEP.' },
    { id: 'native-chrome-picker', status: 'owner-required', detail: 'Mac Chrome picker, including native Cancel and revocation, was not run.' }] };
}
