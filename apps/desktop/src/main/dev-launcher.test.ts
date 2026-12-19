import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const launcher = fileURLToPath(new URL('../../scripts/launch-dev.ts', import.meta.url));
const fakePnpm = `
  import assert from 'node:assert/strict';
  import { spawn } from 'node:child_process';
  assert.deepEqual(process.argv.slice(2), ['run', 'build:main']);
  const worker = spawn(process.execPath, ['--eval', 'setTimeout(() => {}, 20_000)'], { stdio: 'inherit' });
  worker.once('spawn', () => console.log('building ' + process.pid + ' ' + worker.pid));
  worker.once('exit', () => { process.exitCode = 1; });
`;

async function availablePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise<void>((resolve) => { server.close(() => resolve()); });
  return String(address.port);
}

function killIfRunning(pid: number) {
  try { process.kill(pid, 'SIGKILL'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
}

const shutdowns = [
  { signal: 'SIGHUP', expected: [0, null], name: 'a terminal hangup' },
  { signal: 'SIGKILL', expected: [null, 'SIGKILL'], name: 'the launcher being killed' },
] as const;

for (const { signal, expected, name } of shutdowns) {
  test(`the desktop build and its worker exit after ${name}`, { skip: process.platform === 'win32' }, async (t) => {
    const deadline = AbortSignal.timeout(10_000);
    const dir = await mkdtemp(join(tmpdir(), 'difm-dev-build-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const pnpm = join(dir, 'pnpm.mjs');
    await writeFile(pnpm, fakePnpm);
    const child = spawn(process.execPath, [launcher, 'desktop'], {
      env: { ...process.env, npm_execpath: pnpm, npm_config_user_agent: 'pnpm/test', DIFM_DESKTOP_DEV_PORT: await availablePort() },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });

    // The launcher, build and worker all inherit this pipe. Close waits for every writer.
    const closed = once(child, 'close', { signal: deadline });
    void closed.catch(() => {}); // Also observed when readiness times out first.
    const lines = createInterface({ input: child.stdout });
    t.after(() => lines.close());
    const [line] = await once(lines, 'line', { signal: deadline });
    const ready = /^building (\d+) (\d+)$/u.exec(String(line));
    assert.ok(ready, String(line));
    t.after(() => {
      if (!child.stdout.readableEnded) {
        killIfRunning(Number(ready[2]));
        killIfRunning(Number(ready[1]));
      }
    });

    assert.equal(child.kill(signal), true);
    assert.deepEqual(await closed, expected);
  });
}
