import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

const watcher = new URL('../../apps/desktop/scripts/dev-restart.ts', import.meta.url).href;

test('a main source edit stops Electron, rebuilds and launches it again', { timeout: 15_000, skip: process.platform === 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'difm-dev-restart-'));
  const app = join(root, 'apps/desktop');
  const dirs = ['main', 'preload', 'contracts', 'features', 'renderer'].map((dir) => join(app, 'src', dir))
    .concat(['packages', 'features', 'plugins/agent'].map((dir) => join(root, dir)));
  await Promise.all(dirs.map((dir) => mkdir(dir, { recursive: true })));
  const entry = join(app, 'src/main/index.ts');
  await writeFile(entry, '// original');
  const script = `
    import { watchDesktopMain } from ${JSON.stringify(watcher)};
    const appRoot = ${JSON.stringify(app)};
    let generation = 0;
    const launch = () => {
      const { promise: exited, resolve } = Promise.withResolvers();
      console.log('launch ' + ++generation);
      return { exited, stop: () => { console.log('stop ' + generation); resolve(0); }, reap: () => {} };
    };
    const build = () => {
      console.log('build');
      return { exited: Promise.resolve(0), stop: () => {}, reap: () => {} };
    };
    process.exitCode = await watchDesktopMain({ appRoot, launch, build });
  `;
  const child = spawn(process.execPath, ['--input-type=module', '--eval', script], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(child, 'exit');
  const lines = createInterface({ input: child.stdout });
  const seen = [];
  let notify;
  lines.on('line', (line) => { seen.push(line); notify?.(); });
  const signal = AbortSignal.timeout(10_000);
  const waitFor = (line) => new Promise((done, fail) => {
    const abort = () => fail(new Error(JSON.stringify(seen)));
    signal.addEventListener('abort', abort, { once: true });
    notify = () => {
      if (!seen.includes(line)) return;
      signal.removeEventListener('abort', abort);
      notify = undefined;
      done();
    };
    notify();
  });
  try {
    await waitFor('launch 1');
    await writeFile(join(app, 'src/renderer/probe.tsx'), '// renderer edits stay with Vite');
    await writeFile(entry, '// changed');
    await waitFor('launch 2');
    assert.deepEqual(seen, ['launch 1', 'stop 1', '[difm] Rebuilding Electron main process', 'build', 'launch 2']);
    await writeFile(join(root, 'features/probe.css'), 'body { color: inherit; }');
    await waitFor('launch 3');
    assert.deepEqual(seen.slice(5), ['stop 2', '[difm] Rebuilding Electron main process', 'build', 'launch 3']);
    child.kill('SIGTERM');
    assert.deepEqual(await exited, [0, null]);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exited;
    lines.close();
    await rm(root, { recursive: true, force: true });
  }
});
