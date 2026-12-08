import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { openSync, closeSync, writeSync } from 'node:fs';
import { mkdir, readdir, realpath } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { agUiAccept, agUiPath } from '../src/contracts/chat-ag-ui.ts';

const app = resolve(import.meta.dirname, '..');
const engineIds = { codex: 'codex', claude: 'claude', agy: 'antigravity' } as const;
const prompts = ['The reference word is mint. Reply OK.', 'Reply with the reference word only.', 'Repeat it, one word.'];
const usage = 'Usage: node apps/desktop/scripts/measure-chat-turns.ts --engine codex|claude|agy --port 5272 --data-dir NEW_DIRECTORY [--model ID] [--no-build]';
const blockedPorts = new Set([5176, 5178, 5290]);
const seconds = (milliseconds: number | undefined) => milliseconds === undefined ? null : Number((milliseconds / 1000).toFixed(3));

function inputs() {
  const { values } = parseArgs({ options: {
    engine: { type: 'string' }, port: { type: 'string' }, 'data-dir': { type: 'string' },
    model: { type: 'string' }, 'no-build': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) return;
  const engine = values.engine as keyof typeof engineIds;
  const port = Number(values.port);
  if (!Object.hasOwn(engineIds, engine) || !/^\d+$/u.test(values.port ?? '') || port < 1024 || port > 65535 || !values['data-dir']) {
    throw new Error(usage);
  }
  if (blockedPorts.has(port)) throw new Error(`Port ${port} is reserved. Choose a different port.`);
  return { agentId: engineIds[engine], port, dataDir: resolve(values['data-dir']), model: values.model, build: !values['no-build'] };
}

async function prepareProfile(dataDir: string) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const directory = await realpath(dataDir);
  if ((await readdir(directory)).length) throw new Error('Choose an empty data directory for this measurement.');
  return directory;
}

async function assertFreePort(port: number) {
  const socket = createServer();
  await new Promise<void>((resolve, reject) => {
    socket.once('error', reject);
    socket.listen(port, '127.0.0.1', () => socket.close((error) => error ? reject(error) : resolve()));
  });
}

function exited(child: ChildProcess) {
  return new Promise<number | null>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code));
  });
}

type Phase = { runId: string; phase: string; elapsedMs: number; sessionId?: string; resumed?: boolean };
const tracePrefix = /^\[difm:(?:codex|engine)-startup\] /u;

async function withHost<T>({ port, dataDir, signal, action }: {
  port: number; dataDir: string; signal: AbortSignal;
  action: (host: { url: string; token: string; phases: Map<string, Map<string, Phase>> }) => Promise<T>;
}) {
  const url = `http://localhost:${port}`;
  const token = randomBytes(32).toString('hex');
  const log = openSync(join(dataDir, 'measure-chat-turns.log'), 'wx', 0o600);
  const env = { ...process.env, DIFM_DEV_PORT: String(port), DIFM_USER_DATA_DIR: dataDir, DIFM_DEV_OPEN: '0',
    DIFM_CODEX_STARTUP_TIMING: '1', DIFM_AG_UI_EXTERNAL_TOKEN: token };
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'dist/web/web-host/index.js'], {
    cwd: app, env, stdio: ['ignore', 'pipe', log],
  });
  const done = exited(child);
  void done.catch(() => {});
  const phases = new Map<string, Map<string, Phase>>();
  const lines = createInterface({ input: child.stdout! });
  const ready = new Promise<void>((resolve, reject) => {
    lines.on('line', (line) => {
      if (line.includes(`listening at ${url}/`)) resolve();
      if (!tracePrefix.test(line)) return;
      writeSync(log, line + '\n');
      const point = JSON.parse(line.replace(tracePrefix, '')) as Phase;
      if (!point.runId) return;
      const run = phases.get(point.runId) ?? new Map<string, Phase>();
      run.set(point.phase, point);
      phases.set(point.runId, run);
    });
    void done.then(() => reject(new Error('The browser host exited. See measure-chat-turns.log.')), reject);
  });
  try {
    const startup = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
    await Promise.race([ready, delay(120_000, undefined, { signal: startup, ref: false })]);
    startup.throwIfAborted();
    return await action({ url, token, phases });
  } finally {
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      child.kill('SIGTERM');
      if (!await Promise.race([done.then(() => true, () => true), delay(10_000, false, { ref: false })])) child.kill('SIGKILL');
    }
    lines.close();
    closeSync(log);
    await done.catch(() => {});
  }
}

async function sendTurn({ url, token, signal, threadId, messageId, prompt, agentId, model }: {
  url: string; token: string; signal: AbortSignal; threadId: string; messageId: string; prompt: string; agentId: string; model?: string;
}) {
  const resolvedSignal = AbortSignal.any([signal, AbortSignal.timeout(180_000)]);
  const started = performance.now();
  const response = await fetch(url + agUiPath, { method: 'POST', headers: {
    'content-type': 'application/json', authorization: 'Bearer ' + token, accept: agUiAccept,
  }, signal: resolvedSignal, body: JSON.stringify({
    threadId, runId: randomUUID(), state: {}, tools: [], context: [], forwardedProps: { agentId, model },
    messages: [{ id: messageId, role: 'user', content: prompt }],
  }) });
  if (!response.ok) throw new Error(`Chat request returned HTTP ${response.status}.`);
  const frames = (await response.text()).split('\n').filter((line) => line.startsWith('data: '));
  const terminal = frames.map((line) => JSON.parse(line.slice(6)) as { type: string })
    .findLast(({ type }) => type === 'RUN_FINISHED' || type === 'RUN_ERROR');
  return { totalMs: performance.now() - started, succeeded: terminal?.type === 'RUN_FINISHED' };
}

function readAttempts(dataDir: string, threadId: string, messageId: string) {
  const db = new DatabaseSync(join(dataDir, 'chats.db'), { readOnly: true });
  try {
    const conversationId = 'ag-ui-' + createHash('sha256').update(threadId).digest('hex');
    const list = db.prepare('SELECT runId FROM desktop_chat_runs WHERE conversationId = ? AND messageId = ? ORDER BY rowid');
    const attempts = list.all(conversationId, 'reply-' + messageId) as { runId: string }[];
    const usage = db.prepare(`SELECT json_extract(data, '$.usage.input_tokens') AS tokens FROM jini_event_log_entries
      WHERE run_id = ? AND event = 'agent' AND json_extract(data, '$.type') = 'usage'
      AND json_type(data, '$.usage.input_tokens') = 'integer' ORDER BY cursor DESC LIMIT 1`);
    return { attempts: attempts.length, runId: attempts.at(-1)?.runId, tokens: attempts.length ? usage.get(attempts.at(-1)!.runId)?.tokens : undefined };
  } finally { db.close(); }
}

function elapsed(run: Map<string, Phase> | undefined, from: string, to: string) {
  const start = run?.get(from)?.elapsedMs;
  const end = run?.get(to)?.elapsedMs;
  return start === undefined || end === undefined ? undefined : end - start;
}

type Measurement = {
  url: string; token: string; phases: Map<string, Map<string, Phase>>;
  dataDir: string; agentId: string; model?: string; signal: AbortSignal;
};

async function findPhases({ phases, signal }: Measurement, runId?: string) {
  if (!runId) return;
  for (let n = 0; !phases.get(runId)?.has('run_end') && n < 20; n++) await delay(25, undefined, { signal });
  return phases.get(runId);
}

async function measureTurn(input: Measurement, threadId: string, prompt: string, turn: number) {
  const messageId = randomUUID();
  const outcome = await sendTurn({ ...input, threadId, prompt, messageId });
  const { attempts, runId, tokens } = readAttempts(input.dataDir, threadId, messageId);
  const run = await findPhases(input, runId);
  const end = run?.get('run_end');
  return {
    turn, 'spawn → first stdout (s)': seconds(elapsed(run, 'child_spawned', 'first_child_stdout')),
    'first stdout → first model text (s)': outcome.succeeded ? seconds(elapsed(run, 'first_child_stdout', 'first_text')) : null,
    'total (s)': seconds(outcome.totalMs), 'input tokens': tokens ?? null, 'session ID': end?.sessionId ?? null,
    resumed: end?.resumed ?? false, attempts, success: outcome.succeeded && end?.phase === 'run_end',
  };
}

function warmLimit(row: Awaited<ReturnType<typeof measureTurn>>, sessionId: string) {
  const startup = row['spawn → first stdout (s)'];
  return row.resumed && row['session ID'] === sessionId && startup !== null && startup <= 8;
}

function perTurnInputTokens(previous: Awaited<ReturnType<typeof measureTurn>>[], row: Awaited<ReturnType<typeof measureTurn>>) {
  const total = row['input tokens'];
  if (typeof total !== 'number' || !row.resumed) return row;
  const prior = previous.findLast((item) => item['session ID'] === row['session ID'])?.['input tokens'];
  return typeof prior === 'number' && prior <= total ? { ...row, 'input tokens': total - prior } : row;
}

async function measure(input: Measurement) {
  const threadId = randomUUID();
  const results: Awaited<ReturnType<typeof measureTurn>>[] = [];
  for (const [index, prompt] of prompts.entries()) results.push(await measureTurn(input, threadId, prompt, index + 1));
  // Codex and agy carry their accumulated usage counters across resumed turns.
  const cumulative = input.agentId === 'codex' || input.agentId === 'antigravity';
  console.table(cumulative ? results.map((row, i) => perTurnInputTokens(results.slice(0, i), row)) : results);
  const firstSession = results[0]?.['session ID'];
  const complete = results.every((row) => row.success && row['first stdout → first model text (s)'] !== null);
  if (!complete || !firstSession || !results.slice(1).every((row) => warmLimit(row, firstSession))) process.exitCode = 1;
}

async function main() {
  const options = inputs();
  if (!options) { console.log(usage); return; }
  const dataDir = await prepareProfile(options.dataDir);
  await assertFreePort(options.port);
  const stop = new AbortController();
  const abort = () => stop.abort();
  process.on('SIGINT', abort);
  process.on('SIGTERM', abort);
  try {
    if (options.build) {
      const build = spawn('pnpm', ['run', 'build:web'], { cwd: app, stdio: 'inherit', signal: stop.signal, shell: process.platform === 'win32' });
      if (await exited(build) !== 0) throw new Error('The browser host build failed.');
    }
    await withHost({ ...options, dataDir, signal: stop.signal, action: (host) => measure({ ...host, ...options, dataDir, signal: stop.signal }) });
  } finally {
    process.removeListener('SIGINT', abort);
    process.removeListener('SIGTERM', abort);
  }
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Chat measurement failed.');
  process.exitCode = 1;
});
