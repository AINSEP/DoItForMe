import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const app = resolve(import.meta.dirname, '../../apps/desktop');
const samples = {};
const failures = [];
const measure = (start) => Math.round((performance.now() - start) * 10) / 10;
const within = (name, value, budget) => {
  samples[name] = value;
  if (value >= budget) failures.push(name + ' exceeded ' + budget + ' ms');
};
const check = (condition, issue) => { if (!condition) failures.push(issue); };

async function until(action, label, timeout = 20_000) {
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) {
    const result = await action();
    if (result) return result;
    await delay(25);
  }
  throw new Error('Timed out waiting for ' + label);
}

async function availablePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((done) => socket.close(done));
  return port;
}

async function fixture(root) {
  const home = join(root, 'home');
  const bin = join(root, 'bin');
  const discovery = join(home, '.local/share/ainsep');
  const profile = join(root, 'data');
  await Promise.all([mkdir(discovery, { recursive: true }), mkdir(bin), mkdir(profile)]);
  for (const name of ['claude', 'codex']) {
    const args = [join(import.meta.dirname, 'fake-engine.mjs'), root, name];
    const script = `#!${process.execPath}\nrequire('node:child_process').spawn(${JSON.stringify(process.execPath)}, [...${JSON.stringify(args)}, ...process.argv.slice(2)], {stdio: 'inherit'}).on('exit', code => {process.exitCode = code ?? 1});\n`;
    await writeFile(join(bin, name), script, { mode: 0o700 });
  }
  await writeFile(join(discovery, 'companion.json'), JSON.stringify({
    schema: 1, bridgeVersion: 14, node: process.execPath, entry: join(import.meta.dirname, 'fake-companion.mjs'),
  }));
  const events = async () => (await readFile(join(root, 'engine.jsonl'), 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
  return { profile, events, env: {
    HOME: home, PATH: [bin, '/usr/bin', '/bin'].join(':'), LANG: 'C.UTF-8', TMPDIR: root,
    XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), XDG_DATA_HOME: join(home, '.local/share'),
    DIFM_AGENT_PATH: bin, DIFM_USER_DATA_DIR: profile, DIFM_DEV_OPEN: '0', ELECTRON_RUN_AS_NODE: '1',
    DIFM_CHROMIUM_PATH: process.env.DIFM_CHROMIUM_PATH,
    DIFM_CODEX_STARTUP_TIMING: '1', DIFM_OM_STARTUP_TIMING: '1',
  } };
}

async function launchHost(root) {
  const port = await availablePort();
  assert.notEqual(port, 5176);
  const url = 'http://localhost:' + port;
  const { profile, events, env } = await fixture(root);
  const phases = {};
  const start = performance.now();
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'dist/web/web-host/index.js'],
    { cwd: app, env: { ...env, DIFM_DEV_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  const done = once(child, 'exit');
  const lines = createInterface({ input: child.stdout });
  let errors = '';
  child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-6000); });
  lines.on('line', (line) => {
    if (line.startsWith('[difm:om-startup] ')) Object.assign(phases, JSON.parse(line.slice('[difm:om-startup] '.length)));
    if (line.includes('listening at ' + url)) phases.hostReady = measure(start);
  });
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    const ended = await Promise.race([done.then(() => true), delay(4000, false, { ref: false })]);
    if (!ended) { child.kill('SIGKILL'); await done; }
    lines.close();
  };
  try {
    await until(() => {
      if (child.exitCode !== null) throw new Error('Browser host exited: ' + errors);
      return phases.hostReady;
    }, 'loopback host', 35_000);
    return { url, profile, events, phases, start, stop, errors: () => errors };
  } catch (error) {
    await stop();
    throw error;
  }
}

async function seedPackages(root, profile) {
  const directory = join(root, 'synthetic-packages');
  await mkdir(directory);
  // No fixture package can execute anything. Each has a real manifest and inert files.
  const ids = Array.from({ length: 30 }, (_, n) => 'om-timing-' + String(n + 1).padStart(2, '0'));
  await Promise.all(ids.map(async (id) => {
    const path = join(directory, id);
    await mkdir(path);
    await writeFile(join(path, 'plugin.json'), JSON.stringify({ name: id, version: '1.0.0', description: 'Synthetic timing add-on' }));
    await Promise.all(Array.from({ length: 24 }, (_, n) => writeFile(join(path, 'asset-' + n + '.txt'), 'inert fixture')));
  }));
  const db = new DatabaseSync(join(profile, 'app.db'));
  try {
    const insert = db.prepare('INSERT INTO plugin_installs (id, payload, enabled) VALUES (?, ?, 1)');
    db.exec('BEGIN');
    for (const id of ids) insert.run(id, JSON.stringify({ id, root: join(directory, id), name: id, version: '1.0.0',
      description: 'Synthetic timing add-on', family: 'agent', files: ['plugin.json'], skills: [], mcpServers: [] }));
    db.exec('COMMIT');
  } finally { db.close(); }
  return ids;
}

async function settings(page, ids) {
  const result = await page.evaluate(async (ids) => {
    const display = window.difm.appData;
    const legacy = { theme: 'system', wrapTabs: false, hideAssistantButton: false, chatHistoryOpen: false };
    const read = async () => Promise.all([display.readDisplay(legacy), window.difm.plugins.list()]);
    const time = async (work) => { const clock = performance.now(); const data = await work(); return [performance.now() - clock, data]; };
    const [firstRead] = await time(read);
    const [firstWrite] = await time(() => display.saveDisplay({ theme: 'dark', wrapTabs: true }));
    const reads = [];
    const writes = [];
    for (let n = 0; n < 9; n++) {
      const [readMs] = await time(read);
      const [writeMs] = await time(() => display.saveDisplay({ theme: n % 2 ? 'light' : 'dark', wrapTabs: true }));
      reads.push(readMs); writes.push(writeMs);
    }
    const [state, plugins] = await read();
    const known = plugins.filter(({ id, enabled }) => ids.includes(id) && enabled).map(({ id }) => id);
    return { firstRead, firstWrite, reads, writes, known, state };
  }, ids);
  assert.deepEqual(result.known.sort(), ids);
  assert.equal(result.state.theme, 'dark');
  assert.equal(result.state.wrapTabs, true);
  const round = (n) => Number(n.toFixed(1));
  within('settings cold read', round(result.firstRead), 200);
  within('settings cold save', round(result.firstWrite), 200);
  within('settings warm read max', round(Math.max(...result.reads)), 200);
  within('settings warm save max', round(Math.max(...result.writes)), 200);
}

async function discovery(page, host, root) {
  const card = (name) => page.locator('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
  const rescan = page.getByRole('button', { name: 'Rescan PATH', exact: true });
  await page.getByRole('heading', { name: 'Your CLIs' }).waitFor();
  await until(async () => (await card('Claude Code').locator('.difm-cli-badge').first().getAttribute('data-status')) !== 'checking', 'first CLI status');
  samples['first ready CLI visible'] = measure(host.start);
  await until(async () => (await host.events()).some(({ type }) => type === 'models'), 'native model discovery');
  await until(() => rescan.isEnabled(), 'cold scan settled');
  const cold = await page.evaluate(() => window.difm.chat.listAgents());
  check(cold.some(({ models }) => models.some(({ id }) => id === 'claude-om-fixture-first')), 'native cold model absent from inventory');
  samples['cold inventory settled'] = measure(host.start);
  await writeFile(join(root, 'rescan-model'), 'second');
  await writeFile(join(root, 'interrupt-list'), '');
  const interrupted = performance.now();
  await rescan.click();
  await until(async () => (await host.events()).some(({ type }) => type === 'interrupted'), 'native interrupted probe');
  await until(() => rescan.isEnabled(), 'interrupted rescan settled');
  const recovered = await page.evaluate(() => window.difm.chat.listAgents());
  check(recovered.some(({ models }) => models.some(({ id }) => id === 'claude-om-fixture-second')), 'interrupted native listing did not retry automatically');
  samples['interrupted rescan recovery control'] = measure(interrupted);
  await writeFile(join(root, 'rescan-model'), 'third');
  const retried = performance.now();
  await rescan.click();
  await until(() => rescan.isEnabled(), 'retry rescan settled');
  const current = await page.evaluate(() => window.difm.chat.listAgents());
  check(current.some(({ models }) => models.some(({ id }) => id === 'claude-om-fixture-third')), 'retried native model absent from inventory');
  samples['retried model inventory settled'] = measure(retried);
  await page.evaluate(async () => {
    await window.difm.chat.saveSelection({ agentId: 'claude' });
    history.pushState(null, '', '/chat'); dispatchEvent(new PopStateEvent('popstate'));
  });
  const chat = page.locator('section.difm-chat:visible');
  const picker = chat.getByRole('button', { name: /^Model:/u });
  await picker.click();
  const third = page.getByRole('menuitemradio', { name: /fixture third/iu });
  await third.click();
  await until(async () => (await page.evaluate(() => window.difm.chat.readSelection()))?.model === 'claude-om-fixture-third', 'model picker persisted the native model');
  assert.match(await picker.getAttribute('aria-label'), /fixture third/iu);
  assert.equal(await chat.getByText('Scanning PATH…', { exact: true }).count(), 0);
  samples['retried model selected in chat picker'] = measure(retried);
}

async function browserTurn(page, { threadId, runId, prompt, detach, parentRunId }) {
  return page.evaluate(async ({ threadId, runId, prompt, detach, parentRunId }) => {
    const start = performance.now();
    const controller = new AbortController();
    const frames = [];
    let accepted;
    const response = await window.difm.chat.agUiHttp({ signal: controller.signal, input: {
      threadId, runId, state: null, tools: [], context: [], forwardedProps: parentRunId ? {} : { agentId: 'claude' },
      messages: prompt ? [{ id: crypto.randomUUID(), role: 'user', content: prompt }] : [], ...(parentRunId ? { parentRunId } : {}),
    } });
    if (!response.ok) throw new Error('AG-UI HTTP ' + response.status);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        for (let end; (end = buffer.indexOf('\n\n')) !== -1;) {
          const raw = buffer.slice(0, end).split('\n').find((line) => line.startsWith('data: '));
          buffer = buffer.slice(end + 2);
          if (!raw) continue;
          const event = JSON.parse(raw.slice(6));
          frames.push(event);
          if (event.type === 'RUN_STARTED') accepted = performance.now() - start;
        }
        if (detach && accepted !== undefined) {
          await new Promise((done) => setTimeout(done, 100));
          controller.abort(new DOMException('Synthetic client deadline', 'TimeoutError'));
          break;
        }
      }
    } finally { clearTimeout(timeout); }
    return { accepted, frames, total: performance.now() - start };
  }, { threadId, runId, prompt, detach, parentRunId });
}

function persistedTurn(profile, threadId) {
  const db = new DatabaseSync(join(profile, 'chats.db'), { readOnly: true });
  try {
    return {
      users: db.prepare("SELECT content FROM ai_chat_messages WHERE conversation_id = ? AND role = 'user'").all(threadId).map(({ content }) => content),
      runs: db.prepare('SELECT runId FROM desktop_chat_runs WHERE conversationId = ?').all(threadId).length,
    };
  } finally { db.close(); }
}

async function turns(page, host) {
  const threadId = await page.evaluate(async () => (await window.difm.chat.history.create()).id);
  const runId = randomUUID();
  const prompt = 'OM startup measurement ' + randomUUID();
  const initial = await browserTurn(page, { threadId, runId, prompt, detach: true });
  assert.equal(initial.frames.find(({ type }) => type === 'RUN_STARTED')?.runId, runId);
  assert(!initial.frames.some(({ type }) => type === 'TEXT_MESSAGE_CONTENT'));
  within('chat run accepted before model output', Number(initial.accepted.toFixed(1)), 1000);
  const resumed = await browserTurn(page, { threadId, parentRunId: runId, runId: randomUUID() });
  samples['reattach until terminal'] = Number(resumed.total.toFixed(1));
  assert.equal(resumed.frames.find(({ type }) => type === 'RUN_STARTED')?.runId, runId);
  assert.match(resumed.frames.filter(({ type }) => type === 'TEXT_MESSAGE_CONTENT').map(({ delta }) => delta).join(''), /Timing fixture heading/u, JSON.stringify(resumed.frames));
  assert.equal(resumed.frames.at(-1)?.type, 'RUN_FINISHED');
  assert.deepEqual(persistedTurn(host.profile, threadId), { users: [prompt], runs: 1 });
  assert.equal((await host.events()).filter(({ type }) => type === 'prompt').length, 1);
  return threadId;
}

async function toggle(page, host) {
  await page.evaluate(() => { history.pushState(null, '', '/agent-plugins'); dispatchEvent(new PopStateEvent('popstate')); });
  const control = page.getByRole('switch', { name: 'Enable AINSEP in Browsers', exact: true });
  await control.waitFor();
  const before = await host.events();
  const toolNames = before.findLast(({ type }) => type === 'tools')?.names ?? [];
  check(toolNames.some((id) => id.includes('browser_list_tabs')), 'enabled plugin tool absent from first real turn roster');
  assert.equal(await control.getAttribute('aria-checked'), 'true');
  const toggled = performance.now();
  await control.click();
  await until(async () => (await control.getAttribute('aria-checked')) === 'false', 'open plugin page reflects disabled');
  samples['plugin toggle visible'] = measure(toggled);
  const persisted = await page.evaluate(async () => (await window.difm.plugins.list()).find(({ id }) => id === 'ainsep').enabled);
  assert.equal(persisted, false);
  const threadId = await page.evaluate(async () => (await window.difm.chat.history.create()).id);
  const turn = await browserTurn(page, { threadId, runId: randomUUID(), prompt: 'Next turn after toggle' });
  assert.equal(turn.frames.at(-1)?.type, 'RUN_FINISHED', JSON.stringify(turn.frames));
  const after = await host.events();
  const next = after.slice(before.length).findLast(({ type }) => type === 'tools');
  check(next?.names?.length > 0, 'no tool inventory collected for next turn');
  check(next && !next.names.some((id) => id.includes('browser_list_tabs')), 'disabled tool remained in next turn roster');
  samples['after toggle next-turn roster'] = measure(toggled);
  samples['plugin roster sizes'] = { enabled: toolNames.length, disabled: next?.names.length };
}

async function mountedMedia(page) {
  const name = 'om-media-preview.png';
  const id = await page.evaluate(async (name) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 20;
    canvas.getContext('2d').fillRect(0, 0, 20, 20);
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
    const file = new File([blob], name, { type: 'image/png' });
    const result = await window.difm.library.drop({ files: [file] });
    if (result.imported !== 1) throw new Error('Could not import fixture image');
    const found = await window.difm.library.request({ type: 'list', filter: { query: name } });
    history.pushState(null, '', '/library?tab=media'); dispatchEvent(new PopStateEvent('popstate'));
    return found.items.find((row) => row.name === name)?.id;
  }, name);
  assert(id);
  const readSelection = () => page.evaluate(() => window.difmHarness.capturePageContext({}).selection);
  const tile = page.getByRole('button', { name: new RegExp(name, 'u') });
  await tile.waitFor();
  assert.equal(await readSelection(), undefined);
  await tile.click();
  await page.getByRole('heading', { name, exact: true }).waitFor();
  assert.equal((await readSelection())?.id, id);
  assert.equal((await readSelection())?.reference, 'LIB:' + id);
  await page.getByRole('button', { name: 'Back to folder' }).click();
  await until(async () => !await page.getByRole('heading', { name, exact: true }).isVisible(), 'viewer closed');
  assert.equal(await readSelection(), undefined);
  samples['mounted Media exact selection opens and clears'] = true;
}

async function mountedTranscript(page, host, root) {
  const threadId = await page.evaluate(async () => {
    const chat = await window.difm.chat.history.create();
    await window.difm.chat.saveSelection({ agentId: 'claude', model: 'claude-om-fixture-third' });
    history.pushState(null, '', '/chat?conversation=' + chat.id); dispatchEvent(new PopStateEvent('popstate'));
    return chat.id;
  });
  await writeFile(join(root, 'show-chart'), '');
  await writeFile(join(root, 'show-idle'), '');
  try {
    const chat = page.locator('section.difm-chat:visible');
    const input = chat.locator('textarea.jini-composer-input');
    const prompt = 'OM mounted chart and idle regression';
    await input.fill(prompt);
    const start = performance.now();
    await input.press('Enter');
    const chart = chat.locator('.difm-data-view').filter({ hasText: 'Measured values' });
    const before = chart.getByText('Before the chart', { exact: true });
    const after = chart.getByText('After the chart', { exact: true });
    const svg = chart.locator('.difm-chart svg.recharts-surface');
    await svg.waitFor({ timeout: 20_000 });
    const [above, figure, below] = await Promise.all([before.boundingBox(), chart.locator('figure').boundingBox(), after.boundingBox()]);
    assert(above && figure && below);
    assert(figure.y > above.y + above.height && below.y > figure.y + figure.height, 'chart captions must occupy separate visual blocks');
    assert.equal(await chart.locator('table').count(), 0);
    samples['mounted chart with separated captions'] = true;
    const notice = chat.getByText('No response yet. You can keep waiting, or choose Stop and try again.', { exact: true });
    await notice.waitFor({ timeout: 40_000 });
    assert(await chat.locator('button.jini-composer-send--stop').isVisible());
    samples['mounted idle notice before completion'] = measure(start);
    await notice.waitFor({ state: 'hidden', timeout: 15_000 });
    await chat.getByText(/Ordinary text/u).waitFor();
    assert.deepEqual(persistedTurn(host.profile, threadId), { users: [prompt], runs: 1 });
    assert.equal(await page.evaluate(() => globalThis.omUnexpectedScript), undefined);
    samples['mounted OM28 headings level 4'] = await chat.getByRole('heading', { name: 'Timing fixture heading', level: 4 }).count();
    if (!samples['mounted OM28 headings level 4']) assert(await chat.getByText('#### Timing fixture heading', { exact: true }).isVisible());
  } finally {
    await rm(join(root, 'show-chart'), { force: true });
    await rm(join(root, 'show-idle'), { force: true });
  }
}

async function runCheck(name, work) {
  try { await work(); }
  catch (error) { failures.push(name + ': ' + error.message); }
}

// Installed package revisions are read-only. Restore write bits only on directories
// in the newly allocated test root. Never recurse into a symbolic link.
async function writableTree(directory) {
  await chmod(directory, 0o700);
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) await writableTree(join(directory, entry.name));
  }
}

async function main() {
  const root = await mkdtemp(join(tmpdir(), 'difm-om-timing-'));
  let host;
  let browser;
  try {
    assert(existsSync(join(app, 'dist/web/web-host/index.js')), 'Build first with pnpm --filter difm-desktop run build:web');
    const executablePath = process.env.DIFM_CHROMIUM_PATH || process.env.OM_CHROMIUM_EXECUTABLE;
    browser = await chromium.launch({ headless: true, executablePath, args: ['--no-first-run', '--no-default-browser-check'] });
    const page = await browser.newPage();
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort();
    });
    page.setDefaultTimeout(10_000);
    host = await launchHost(root);
    const navigated = performance.now();
    await page.goto(host.url + '/settings?tab=execution', { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Your CLIs' }).waitFor({ timeout: 35_000 });
    samples['cold process to Settings rendered'] = measure(host.start);
    const later = page.getByRole('button', { name: 'Set up later', exact: true });
    await later.click();
    await later.waitFor({ state: 'hidden' });
    await page.getByRole('tab', { name: 'User Interface' }).click();
    await page.getByRole('switch', { name: 'Wrap tabs instead of scrolling' }).waitFor();
    samples['cold process to interactive Settings'] = measure(host.start);
    await page.evaluate(() => { history.pushState(null, '', '/settings?tab=execution'); dispatchEvent(new PopStateEvent('popstate')); });
    samples['host phases'] = host.phases;
    samples['cold navigation to Settings'] = measure(navigated);
    samples['navigation phases'] = await page.evaluate(() => {
      const { responseStart, responseEnd, domInteractive, domContentLoadedEventEnd } = performance.getEntriesByType('navigation')[0];
      return { responseStart, responseEnd, domInteractive, domContentLoadedEventEnd };
    });
    await runCheck('progressive native discovery', () => discovery(page, host, root));
    const ids = await seedPackages(root, host.profile);
    await runCheck('settings with 30 enabled add-ons', () => settings(page, ids));
    await runCheck('chat accepts and reattaches one turn', () => turns(page, host));
    await runCheck('open plugin page and next turn observe toggle', () => toggle(page, host));
    await runCheck('mounted Media selection', () => mountedMedia(page));
    await runCheck('mounted chart and idle transcript', () => mountedTranscript(page, host, root));
    samples['fixture protocol events'] = (await host.events()).map(({ type, engine, model, message }) => ({ type, engine, model, message }));
    if (failures.length && host.errors()) console.error(host.errors());
  } finally {
    await browser?.close();
    await host?.stop();
    await writableTree(root);
    await rm(root, { recursive: true, force: true });
  }
}

try { await main(); } catch (error) { failures.push(error.stack); }
console.log(JSON.stringify({ samples, failures }, null, 2));
if (failures.length) process.exitCode = 1;
