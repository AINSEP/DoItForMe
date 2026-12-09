#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs, stripVTControlCharacters } from 'node:util';
import { launchBrowser } from '../evals/lib/browser.mjs';
import { removeTempProfile } from '../evals/lib/temp-profile.mjs';
import { query } from '../evals/lib/db.mjs';
import { buildApp, startHost, stopHost } from '../evals/lib/server.mjs';
import { readFakeCalendar } from '../evals/fixtures/fake-calendar.mjs';
import { crossPage, journeys } from './sections.mjs';

const root = path.join(import.meta.dirname, '..');
const { values: options } = parseArgs({ options: {
  section: { type: 'string' }, port: { type: 'string', default: '5264' }, 'skip-build': { type: 'boolean' }, list: { type: 'boolean' },
  'report-suffix': { type: 'string' },
} });
const list = { ...journeys, 'cross-page': crossPage };
if (options.list) {
  console.log(Object.keys(list).join('\n'));
  process.exit(0);
}
if (process.env.CI || process.env.CODEX_CI || process.env.CODEX_SANDBOX) {
  throw new Error('Run these browser journeys locally only when the owner or coordinator asks.');
}
const keys = options.section ? options.section.split(',').map((key) => key.trim()) : Object.keys(list);
if (!keys.every((key) => Object.hasOwn(list, key))) throw new Error(`Unknown section. Choose from ${Object.keys(list).join(', ')}.`);
const suffix = options['report-suffix'];
if (suffix && !/^[a-z0-9-]+$/.test(suffix)) throw new Error('Use lowercase letters, digits or hyphens for the report suffix.');
const date = new Date().toLocaleDateString('sv-SE');
const stem = date + (suffix ? '-' + suffix : '');
const out = path.join(root, 'development', 'journeys');
const shots = path.join(out, `${stem}-screenshots`);
const profile = await mkdtemp(path.join(os.tmpdir(), 'difm-journeys-'));
const dataDir = path.join(profile, 'data');
const port = Number(options.port);
const report = [];
const heading = '# Browser journeys ' + date;
let browser, host, page;
let pageError;

function record(section, name, status, detail = '') {
  report.push({ section, name, status, detail });
  console.log(`${status} ${section} · ${name}${detail ? ' · ' + detail : ''}`);
}

async function failure(section, name, error) {
  const shot = `${section.replace('*', 'pinned')}-${report.length + 1}.png`;
  const file = path.join(shots, shot);
  const detail = [stripVTControlCharacters(error?.message ?? String(error)).split('\n').slice(0, 6).join(' '), pageError].filter(Boolean).join(' · ');
  await mkdir(shots, { recursive: true });
  const captured = page && await page.screenshot({ timeout: 3000, path: file }).then(() => true, () => false);
  record(section, name, 'FAIL', captured ? `${detail} [Screenshot](${path.basename(shots)}/${shot})` : detail);
}

async function cleanup() {
  await browser?.browser.close().catch(() => {});
  await browser?.server.close().catch(() => {});
  if (host) await stopHost({ host, port });
  await removeTempProfile(profile);
}

try {
  if (!options['skip-build']) await buildApp({ repo: root, logFile: path.join(profile, 'build.log'), log: console.log });
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/seed-demo.mjs', '--user-data', dataDir],
    { cwd: root, stdio: 'inherit', timeout: 300_000 });
  host = await startHost({ repo: root, port, dataDir, calendarFixture: true, logFile: path.join(profile, 'host.log'), log: console.log });
  browser = await launchBrowser({ log: console.log });
  const context = await browser.browser.newContext({ viewport: { width: 1450, height: 950 }, locale: 'en-US' });
  page = await context.newPage();
  page.setDefaultTimeout(6500);
  page.on('pageerror', (error) => { pageError = stripVTControlCharacters(error.message).slice(0, 400); });
  const openApp = async () => {
    await page.goto(host.url, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    await page.locator('main').waitFor({ state: 'visible', timeout: 180_000 });
  };
  await openApp();
  const go = async (route) => {
    if (!await page.locator('main').count()) await openApp();
    const sidebar = page.locator('nav,aside');
    const selector = route === 'view-*' ? 'a[href^="#/view-"]' : `a[href="#/${route}"]`;
    await sidebar.locator(selector).first().click();
    if (route === 'view-*') {
      const href = await sidebar.locator(selector).first().getAttribute('href');
      const expected = href?.slice('#/view-'.length);
      await page.waitForURL((url) => {
        const slug = /^#\/view-([a-z0-9-]+)$/u.exec(url.hash)?.[1];
        if (!slug || slug === expected) return false;
        const [row] = query({ dataDir, sql: "SELECT id FROM route_record_slugs WHERE family='view' AND slug=?", params: [slug] });
        return row?.id === expected;
      });
    } else await page.waitForURL((url) => url.hash.split('?')[0] === '#/' + route);
  };
  const read = (sql, params) => query({ dataDir, sql, params });
  const calendar = () => readFakeCalendar(dataDir);
  for (const section of keys) {
    pageError = undefined;
    const step = async (name, perform) => {
      try {
        await perform();
        record(section, name, 'PASS');
      } catch (error) {
        await failure(section, name, error);
        await page.keyboard.press('Escape').catch(() => {});
      }
    };
    try {
      if (!['browser', 'cross-page'].includes(section)) await go(section);
      await list[section]({ page, read, calendar, step, go });
    } catch (error) { await failure(section, 'Open the page and run the journey', error); }
    await page.keyboard.press('Escape').catch(() => {});
  }
} catch (error) {
  await failure('setup', 'Start the browser-mode app', error);
} finally {
  await cleanup().catch((error) => failure('cleanup', 'Remove the isolated profile', error));
}

const failures = report.filter(({ status }) => status === 'FAIL').length;
const escapeCell = (value) => value.replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
const markdown = [heading, '', `Seeded profile, Playwright bundled Chromium, browser mode on localhost:${port}. ${report.length - failures} passed, ${failures} failed.`,
  '', '| Section | Step | Result | Evidence |', '| --- | --- | --- | --- |',
  ...report.map(({ section, name, status, detail }) => `| ${section} | ${escapeCell(name)} | ${status} | ${escapeCell(detail)} |`), ''].join('\n');
await mkdir(out, { recursive: true });
const file = path.join(out, stem + '.md');
await writeFile(file, markdown);
console.log(file);
process.exitCode = failures ? 1 : 0;
