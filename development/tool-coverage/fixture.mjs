import { matchesRecordHash } from '../../evals/lib/route-slugs.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { createToolNameMap } from '@jini-ai/core';
import { captureFailure, publish, waitForJson } from './artifacts.mjs';
import { watchHost } from './host-start.mjs';
import { routeOfUrl } from '../../evals/lib/route-url.mjs';

const app = resolve(import.meta.dirname, '../../apps/desktop');
const owner = 'http://localhost';

async function loopbackPort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((done) => socket.close(done));
  return port === 5176 ? loopbackPort() : port;
}

async function clean(root) {
  // Bundled plugin installs contain read-only directories. Never follow symlinks.
  await chmod(root, 0o700);
  for (const entry of await readdir(root, { withFileTypes: true })) if (entry.isDirectory()) await clean(join(root, entry.name));
}

async function writeCli(bin, root, name, script) {
  const engine = join(import.meta.dirname, script);
  const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
  // Stop observes the CLI process exiting. Keep its streams on that process.
  const wrapper = '#!/bin/sh\nexec ' + [process.execPath, engine, root].map(quote).join(' ') + ' "$@"\n';
  await writeFile(join(bin, name), wrapper, { mode: 0o700 });
}

async function startHost(root, port, withCompanion, ranker, hostChromium, telegramOrigin, openCode, providerPort) {
  const home = join(root, 'home');
  const bin = join(root, 'bin');
  const profile = join(root, 'data');
  const discovery = join(home, '.local/share/ainsep');
  await Promise.all([mkdir(discovery, { recursive: true }), mkdir(bin, { recursive: true }), mkdir(profile, { recursive: true })]);
  await writeCli(bin, root, 'claude', 'fixture-engine.mjs');
  if (openCode) await writeCli(bin, root, 'opencode', 'fixture-opencode.mjs');
  // The companion offers only local metadata, and never forwards a browser call.
  if (withCompanion) await publish(join(discovery, 'companion.json'), { schema: 1, bridgeVersion: 14, node: process.execPath,
    entry: resolve(import.meta.dirname, 'fixture-companion.mjs') });
  const url = owner + ':' + port;
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(import.meta.dirname, 'host.mjs')],
    { cwd: app, env: {
      HOME: home, PATH: [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter), LANG: 'C.UTF-8', TMPDIR: root,
      XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), XDG_DATA_HOME: join(home, '.local/share'),
      DIFM_AGENT_PATH: bin, DIFM_USER_DATA_DIR: profile, DIFM_DEV_OPEN: '0', ELECTRON_RUN_AS_NODE: '1',
      // Keeps the thrown message and stack of a failed turn, which the failure report below prints.
      DIFM_AI_TRACE: '1', TOOL_COVERAGE_PROVIDER_PORT: providerPort,
      DIFM_CHROMIUM_PATH: hostChromium,
      ...(telegramOrigin && { TOOL_COVERAGE_TELEGRAM_ORIGIN: telegramOrigin }),
      DIFM_DEV_PORT: String(port), TOOL_COVERAGE_FIXTURE: root,
      ...(process.env.DIFM_COMMAND_CONFORMANCE && { DIFM_COMMAND_CONFORMANCE: process.env.DIFM_COMMAND_CONFORMANCE }),
      ...(ranker && { DIFM_COMMAND_RANKER: ranker, DIFM_COMMAND_RANKING_AUDIT: '1' }),
    }, stdio: ['ignore', 'pipe', 'pipe'] });
  const { started, stop, errors } = watchHost(child);
  try {
    await started(url);
    return { url, profile, stop, errors };
  } catch (failure) {
    try { await stop(); }
    catch (shutdown) { throw new AggregateError([failure, shutdown], 'Fixture host startup and shutdown failed'); }
    throw failure;
  }
}

function parseResult(result, name) {
  assert(!result.isError, JSON.stringify(result.content));
  const content = result.structuredContent ?? JSON.parse(result.content[0].text);
  if (['search_tools', 'describe_tool', 'execute_delegated_tool', 'execute_readonly_delegated_tool'].includes(name)) return content;
  assert.equal(content.status, 'completed', JSON.stringify(content));
  return content.output;
}

export async function createFixture(directory, label = 'fixture', { withCompanion = true, ranker = process.env.DIFM_COMMAND_RANKER, builtInBrowser = false, telegramOrigin, openCode = false, providerPort } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'difm-tool-coverage-'));
  let browser;
  let host;
  let page;
  async function close() {
    try { await browser?.close(); }
    finally {
      try { await host?.stop(); }
      // bug#8913: a host child can still write into root/data after stop(), so retry the ENOTEMPTY removal.
      finally { await clean(root); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
    }
  }
  try {
    const chromiumPath = process.env.DIFM_CHROMIUM_PATH || (process.env.DIFM_COVERAGE_CHROMIUM
      ?? (!existsSync(chromium.executablePath()) && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined));
    const hostChromium = builtInBrowser ? chromiumPath ?? chromium.executablePath() : undefined;
    const port = await loopbackPort();
    if (providerPort) await publish(join(root, 'provider.json'), { port: providerPort });
    const start = () => startHost(root, port, withCompanion, ranker, hostChromium, telegramOrigin, openCode, providerPort);
    host = await start();
    async function restart() {
      await host.stop();
      host = await start();
      await page.reload();
    }
    browser = await chromium.launch({ headless: true, executablePath: chromiumPath,
      env: { HOME: join(root, 'home'), PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' } });
    page = await browser.newPage();
    await page.route('**/*', (route) => new URL(route.request().url()).origin === host.url ? route.continue() : route.abort());
    await page.goto(host.url);
    const later = page.getByRole('button', { name: 'Set up later', exact: true });
    await later.click({ timeout: 35_000 });
    // The modal closes only after the choice is saved. Until then the page is inert and fill() there is silently lost.
    await later.waitFor({ state: 'hidden', timeout: 35_000 });
    return { page, get host() { return host; }, root, close, restart, phoneTurn: (send, work) => runPhoneTurn({ host, root, send, work }), scheduleTurn: (work) => runScheduleTurn({ page, host, root, work }), taskTurn: (input, work) => runTaskTurn({ page, host, root, input, work }), turn: (work, context, says, threadId) => runTurn({ page, host, root, work, context, says, threadId }),
      typedTurn: (submit, work) => runTypedTurn({ host, root, submit, work }) };
  } catch (error) {
    await captureFailure(page, directory, label + '-setup');
    await close();
    throw error;
  }
}

async function runTurn({ page, host, root, work, context = {}, says = '', threadId }) {
  const id = randomUUID();
  const dir = join(root, id);
  await mkdir(dir);
  // A new chat, unless the test continues one it already has.
  const finished = page.evaluate(async ({ id, context, says, existing }) => {
    const threadId = existing ?? (await window.difm.chat.history.create()).id;
    const events = [];
    window.coverageApproval = undefined;
    const response = await window.difm.chat.agUiHttp({ signal: AbortSignal.timeout(65_000), input: {
      threadId, runId: id, state: null, tools: [], context: [], forwardedProps: { agentId: 'claude', ...context },
      messages: [{ id: crypto.randomUUID(), role: 'user', content: ['tool-coverage fixture ' + id, says].filter(Boolean).join('\n') }],
    } });
    if (!response.ok) throw new Error('AG-UI HTTP ' + response.status);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    const live = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let end;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const line = buffer.slice(0, end).split('\n').find((row) => row.startsWith('data: '));
        buffer = buffer.slice(end + 2);
        if (!line) continue;
        const event = JSON.parse(line.slice(6));
        events.push(event);
        recordApproval(event);
        if (event.type === 'CUSTOM' && event.name === 'difm.open-page') {
          history.pushState(null, '', '/' + event.value);
          dispatchEvent(new PopStateEvent('popstate'));
        }
        if (event.type === 'CUSTOM' && event.name === 'difm.live-document') {
          live.push(window.difmHarness.answerLiveDocument({
            token: event.value, bridge: window.difm.chat, editorHash: location.pathname + location.search, signal: AbortSignal.timeout(10_000),
          }));
        }
      }
    }
    await Promise.all(live);
    return events;

    function recordApproval(event) {
      const resource = event.value?.resource;
      if (event.name !== 'difm.ext.mcp-ui' || !resource?.uri?.startsWith('ui://difm/approval/')) return;
      const exchange = /"__exchangeId"\s*:\s*"([a-f0-9-]+)"/u.exec(resource.text)?.[1];
      if (!exchange) return;
      const text = new DOMParser().parseFromString(resource.text, 'text/html').body.textContent;
      window.coverageApproval = { exchange, threadId, text };
    }
  }, { id, context, says, existing: threadId });
  return connectTurn({ dir, root, host, work: (turn) => work({ ...turn, approve: (expected, decision) => approve(page, expected, decision) }), finished });
}

/** A turn the person starts themselves: `submit` types the marker into the page. */
async function runTypedTurn({ host, root, submit, work }) {
  const id = randomUUID();
  const dir = join(root, id);
  await mkdir(dir);
  await submit('tool-coverage fixture ' + id);
  return connectTurn({ dir, root, host, work });
}

async function approve(page, expected, answer = 'confirm') {
  await (await page.waitForFunction(() => Boolean(window.coverageApproval), null, { timeout: 7000 })).dispose();
  // Take the card, so a second approval in the same turn waits for its own card.
  const card = await page.evaluate(() => {
    const shown = window.coverageApproval;
    window.coverageApproval = undefined;
    return shown;
  });
  try {
    for (const text of expected) assert(card.text.includes(text), 'Approval is missing ' + text + ': ' + card.text);
  } catch (error) {
    await decide('cancel');
    throw error;
  }
  await decide(answer);

  async function decide(decision) {
    await page.evaluate(({ exchange, threadId, decision }) => window.difm.chat.approvals.recordDecision({
      conversationId: threadId, answer: { __exchangeId: exchange, decision },
    }), { ...card, decision });
  }
}

async function runPhoneTurn({ host, root, send, work }) {
  const marker = randomUUID();
  const dir = join(root, marker);
  await mkdir(dir);
  await send('tool-coverage fixture ' + marker);
  return connectTurn({ dir, root, host, work });
}

async function runScheduleTurn({ page, host, root, work }) {
  const marker = randomUUID();
  const dir = join(root, marker);
  await mkdir(dir);
  await runTurn({ page, host, root, work: async ({ call, approve }) => {
    const invoke = (toolId, input) => call('execute_delegated_tool', { toolId, input });
    const input = { name: 'Coverage run', enabled: true, catchUp: false, limits: { timeMs: 120_000, tokens: 10_000, costMicros: 0 },
      job: { kind: 'agent', handler: 'run-prompt', input: { engine: 'claude', prompt: 'Initial fixture prompt' } },
      timing: { kind: 'once', at: Date.now() + 3_600_000 }, timezone: 'UTC' };
    const saved = await invoke('schedule.create', { input });
    const prompt = 'tool-coverage fixture ' + marker;
    const edited = { ...input, job: { ...input.job, input: { ...input.job.input, prompt } } };
    await invoke('schedule.update', { id: saved.id, input: edited });
    const { schedules } = await invoke('schedule.list', {});
    assert.equal(schedules.find(({ id }) => id === saved.id)?.input.job.input.prompt, prompt);
    await Promise.all([invoke('schedule.run', { id: saved.id }), approve(['Run the schedule now'])]);
  } });
  return connectTurn({ dir, root, host, work });
}

async function runTaskTurn({ page, host, root, input, work }) {
  const marker = randomUUID();
  // The real task prompt includes the title. Its marker lets the same synthetic
  // CLI rendezvous with this test after the background run creates its own ID.
  const dir = join(root, marker);
  await mkdir(dir);
  const claim = await runTurn({ page, host, root, work: async ({ call, approve }) => {
    const invoke = (toolId, input) => call('execute_delegated_tool', { toolId, input });
    const task = await invoke('task.create', { ...input, title: 'tool-coverage fixture ' + marker });
    const [run] = await Promise.all([
      invoke('task.run', { id: task.id, agentId: 'claude', browserAccess: 'none' }),
      approve(['Run task', task.title, 'Claude Code']),
    ]);
    return { task, run };
  } });
  assert.equal(claim.run.state, 'running');
  return connectTurn({ dir, root, host, work: (turn) => work(turn, claim) });
}

/** Saved diagnostics keep only ids; the fixture's own trace store holds what was thrown. It is written in the background. */
async function thrownErrors(profile) {
  await delay(1000);
  try {
    const store = new DatabaseSync(join(profile, 'trace.sqlite'), { readOnly: true, timeout: 5000 });
    try { return '\n' + JSON.stringify(store.prepare('SELECT operation, message, stack FROM errors ORDER BY occurred_at DESC LIMIT 5').all()); }
    finally { store.close(); }
  } catch (error) { return '\nTrace store unreadable: ' + error.message; }
}

async function connectTurn({ dir, root, host, work, finished }) {
  // Attach a rejection handler now; if the turn fails early, surface its terminal/error instead of waiting for a file.
  const premature = finished?.then(async (events) => { throw new Error('Fixture turn ended before the synthetic engine connected: ' + JSON.stringify(events.at(-1)) + host.errors() + await thrownErrors(host.profile)); });
  let n = 0;
  let connected = false;
  try {
    const ready = waitForJson(join(dir, 'mcp.json'));
    const { names, error } = await (premature ? Promise.race([ready, premature]) : ready);
    assert(!error, error);
    assert(names.length && new Set(names).size === names.length, 'Invalid MCP tools/list result');
    connected = true;
    const call = async (name, args) => {
      assert(names.includes(name), 'Not advertised by tools/list: ' + name);
      const result = await callRaw(name, args);
      try { return parseResult(result, name); }
      catch (error) {
        if (result.isError) {
          const diagnostics = await readFile(join(host.profile, 'diagnostics-errors.json'), 'utf8').catch(() => '[]');
          const incident = JSON.parse(diagnostics).find(({ id }) => error.message.includes(id));
          if (incident) throw new Error(error.message + '\n' + JSON.stringify(incident), { cause: error });
        }
        throw error;
      }
    };
    const startCall = async (name, args) => {
      assert(names.includes(name), 'Not advertised by tools/list: ' + name);
      const index = n++;
      await publish(join(dir, index + '-call.json'), { name, arguments: args });
      return index;
    };
    const callRaw = async (name, args) => {
      const index = await startCall(name, args);
      const { result, error: issue } = await waitForJson(join(dir, index + '-result.json'));
      assert(!issue, issue);
      return result;
    };
    const inventory = async () => JSON.parse(await readFile(join(root, 'registry.json'), 'utf8'));
    const catalog = async () => {
      const { commands, mcp, invalidExamples } = await inventory();
      assert.deepEqual(invalidExamples, [], "Executable command examples must pass their input schemas");
      // Decode only MCP registry names. Commands are invoked by ID, never by a wire alias.
      const map = createToolNameMap({ toolIds: mcp.filter(({ available }) => available).map(({ name }) => name) });
      const unique = new Map();
      for (const { name, available } of [...commands, ...mcp,
        ...names.map((wire) => ({ name: map.toolIdFor({ wireName: wire }) ?? wire, available: true }))]) {
        if (name === 'difm_command_dispatch') continue;
      unique.set(name, { name, available: Boolean(available || unique.get(name)?.available) });
      }
      return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
    };
    return await work({ call, callRaw, startCall, catalog, names, inventory });
  } finally {
    if (connected) {
      await publish(join(dir, n + '-call.json'), { end: true });
      const events = await finished;
      if (events) assert.equal(events.at(-1)?.type, 'RUN_FINISHED', JSON.stringify(events.at(-1)));
    }
  }
}

export function expectRecordHref(fixture, actual, legacy) {
  assert(matchesRecordHash(fixture.host.profile, actual, legacy), actual + ' should resolve to ' + legacy);
}

export function waitForRecordHref(fixture, legacy) {
  return fixture.page.waitForURL(({ href }) => matchesRecordHash(fixture.host.profile, routeOfUrl(href), legacy));
}

export async function runModel(page, agentId, model, thread, prompt) {
  return page.evaluate(async ({ agentId, model, thread, prompt }) => {
    const threadId = thread ?? (await window.difm.chat.history.create()).id;
    const response = await window.difm.chat.agUiHttp({ signal: AbortSignal.timeout(20000), input: {
      threadId, runId: crypto.randomUUID(), state: null, tools: [], context: [], forwardedProps: { agentId, model, typed: true },
      messages: [{ id: crypto.randomUUID(), role: 'user', content: prompt ?? 'Review the delivery checklist.' }],
    } });
    return response.text();
  }, { agentId, model, thread, prompt });
}
