// Run after build:web. No real Codex executable, login or tool calls are involved.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

const app = resolve(import.meta.dirname, '../../apps/desktop');

async function freePort() {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((done) => listener.close(done));
  return port === 5176 ? freePort() : port;
}

async function clean(dir) {
  await chmod(dir, 0o700);
  for (const entry of await readdir(dir, { withFileTypes: true })) if (entry.isDirectory()) await clean(join(dir, entry.name));
}

// The switches the person can turn off in Settings. Saved off, a run needs no delete card, so it may use `codex exec`.
const cliSwitches = ['shell', 'fileWrite', 'userMcp', 'subagents', 'userSettings', 'web', 'workflows', 'loginEnvironment'];

function saveCliAccessOff(profile) {
  const db = new DatabaseSync(join(profile, 'app.db'));
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)')
      .run('cliAccess', JSON.stringify(Object.fromEntries(cliSwitches.map((key) => [key, false]))));
  } finally { db.close(); }
}

async function startFixture(root, { appServer }) {
  const port = await freePort();
  const url = `http://localhost:${port}`;
  const record = join(root, 'launches.jsonl');
  const bin = join(root, 'bin');
  const home = join(root, 'home');
  const profile = join(root, 'data');
  await Promise.all([bin, home, profile].map((dir) => mkdir(dir)));
  const fake = await readFile(join(import.meta.dirname, 'fake-codex.cjs'), 'utf8');
  await writeFile(join(bin, 'codex'), `#!${process.execPath}\nconst record = ${JSON.stringify(record)};\nconst appServer = ${appServer};\n${fake}`, { mode: 0o700 });
  const token = randomUUID();
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'dist/web/web-host/index.js'], { cwd: app,
    env: { HOME: home, PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`, TMPDIR: root, LANG: 'C.UTF-8',
      DIFM_AGENT_PATH: bin, DIFM_USER_DATA_DIR: profile, DIFM_DEV_PORT: String(port), DIFM_DEV_OPEN: '0',
      XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), XDG_DATA_HOME: join(home, '.local/share'),
      DIFM_AG_UI_EXTERNAL_TOKEN: token },
    stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = once(child, 'exit');
  const lines = createInterface({ input: child.stdout });
  const stop = async () => {
    child.kill('SIGTERM');
    if (!await Promise.race([exited.then(() => true), delay(5000, false, { ref: false })])) {
      child.kill('SIGKILL');
      await exited;
    }
    lines.close();
  };
  let stderr = '';
  child.stderr.on('data', (data) => { stderr = (stderr + data).slice(-4000); });
  const ready = new Promise((done) => lines.on('line', (line) => {
    if (line.includes('listening at ' + url)) done(true);
  }));
  if (!await Promise.race([ready, exited.then(() => false), delay(45_000, false, { ref: false })])) {
    await stop();
    assert.fail('Fixture host failed to start: ' + stderr);
  }
  return { stop, url, token, record, profile, errors: () => stderr };
}

async function turn({ url, token, errors, record }, threadId, number) {
  const start = Date.now();
  const response = await fetch(url + '/__difm/ag-ui', {
    method: 'POST', signal: AbortSignal.timeout(30_000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'text/event-stream; agui=1' },
    body: JSON.stringify({ threadId, runId: randomUUID(), state: null, tools: [], context: [],
      forwardedProps: { agentId: 'codex' }, messages: [{ id: randomUUID(), role: 'user', content: 'Fixture turn ' + number }] }),
  });
  const body = await response.text();
  assert(response.ok, body);
  const events = body.split('\n').filter((line) => line.startsWith('data: ')).map((line) => JSON.parse(line.slice(6)));
  if (events.at(-1)?.type !== 'RUN_FINISHED') {
    assert.fail(JSON.stringify(events) + '\n' + errors() + '\n' + await readFile(record, 'utf8').catch(() => 'No fake binary launches'));
  }
  return { start, completed: Date.now() };
}

async function threeTurns({ appServer, cliAccessOff }) {
  const root = await mkdtemp(join(tmpdir(), 'difm-owed-codex-'));
  let host;
  try {
    host = await startFixture(root, { appServer });
    if (cliAccessOff) saveCliAccessOff(host.profile);
    const threadId = randomUUID();
    const timings = [];
    for (let i = 1; i <= 3; i++) timings.push(await turn(host, threadId, i));
    const calls = (await readFile(host.record, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
    const launches = calls.filter(({ thread }) => Boolean(thread));
    console.info('Codex fixture CLI modes:', launches.map(({ mode }) => mode));
    console.info('Codex fixture probe processes:', calls.length - launches.length);
    console.info('Fake Codex overhead (request→child JS / request→terminal, ms):',
      timings.map(({ start, completed }, i) => [launches[i]?.at - start, completed - start]));
    return launches;
  } finally {
    try { await host?.stop(); }
    finally { await clean(root); await rm(root, { recursive: true, force: true }); }
  }
}

const skip = process.platform === 'win32';

test('three Codex chat messages launch three CLI processes but create only one session', { skip }, async () => {
  // A Codex with no `app-server`: Jini runs one `codex exec` a message, which holds no delete card.
  const launches = await threeTurns({ appServer: false, cliAccessOff: true });
  assert.equal(launches.length, 3);
  assert.equal(new Set(launches.map(({ pid }) => pid)).size, 3);
  assert.deepEqual(launches.map(({ mode }) => mode), ['create', 'resume', 'resume']);
  assert.deepEqual(launches.map(({ thread }) => thread), [launches[0].thread, launches[0].thread, launches[0].thread]);
});

test('with Full CLI access three Codex chat messages keep one session in a live process', { skip }, async () => {
  // Nothing is saved, so the switches are on. The second message resumes in a new process, which the third reuses.
  const launches = await threeTurns({ appServer: true, cliAccessOff: false });
  assert.deepEqual(launches.map(({ mode }) => mode), ['create', 'resume']);
  assert.equal(new Set(launches.map(({ pid }) => pid)).size, 2);
  assert.equal(launches[1].thread, launches[0].thread);
});
