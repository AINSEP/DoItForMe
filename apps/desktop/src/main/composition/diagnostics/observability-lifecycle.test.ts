import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { TraceLaunch } from '@jini-ai/core/contracts/observability';
import { createDiagnostics } from './index.ts';

const launchFixture = `
  const [module, userData, version] = process.argv.slice(1);
  const { createDiagnostics } = await import(module);
  const diagnostics = await createDiagnostics({ userData, version, role: 'site-server' });
  process.once('message', async () => {
    await diagnostics.closeTraces();
    process.disconnect();
  });
  const readLaunch = async () => {
    const { launches } = await diagnostics.localObservability.reader.readLaunches({ appVersion: version });
    return launches[0];
  };
  // Device metadata arrives asynchronously. Some hosts never supply a model.
  let row = await readLaunch();
  for (let attempt = 0; row.computerModel === null && attempt < 40; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    row = await readLaunch();
  }
  process.send(row);
`;

async function launch(t: TestContext, userData: string, version: string) {
  const child = spawn(process.execPath, ['--conditions=@difm/source', '--import', 'tsx', '--input-type=module',
    '--eval', launchFixture, new URL('./index.ts', import.meta.url).href, userData, version],
  { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const exit = once(child, 'exit');
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exit;
  });
  const [message] = await once(child, 'message', { signal: AbortSignal.timeout(20_000) });
  const row = message as TraceLaunch;
  assert.equal(row.appVersion, version);
  assert.equal(row.status, 'running');
  return { child, exit, row };
}

test('clean stop and killed process are distinguished when the trace opens again', { timeout: 60_000 }, async (t) => {
  const userData = await mkdtemp(join(tmpdir(), 'difm-launch-lifecycle-'));
  try {
    const clean = await launch(t, userData, 'clean-fixture');
    clean.child.send('quit');
    assert.deepEqual(await clean.exit, [0, null]);

    const killed = await launch(t, userData, 'killed-fixture');
    assert.ok(killed.child.kill('SIGKILL'));
    assert.deepEqual(await killed.exit, [null, 'SIGKILL']);

    const next = await createDiagnostics({ userData, version: 'next-fixture', role: 'site-server' });
    try {
      const reader = next.localObservability!.reader;
      const { launches } = await reader.readLaunches!();
      assert.equal(launches.find(({ launchId }) => launchId === clean.row.launchId)?.status, 'stopped');
      const ended = launches.find(({ launchId }) => launchId === killed.row.launchId);
      assert.deepEqual(ended, { ...killed.row, status: 'ended_unexpectedly' });

      const { rows } = await reader.readCrashes!();
      assert.equal(rows.length, 1);
      const crash = rows[0]!;
      assert.equal(crash.launchId, killed.row.launchId);
      assert.equal(crash.appVersion, killed.row.appVersion);
      assert.equal(crash.computerModel, killed.row.computerModel);
      assert.equal(crash.reason, 'ended_unexpectedly');
    } finally { await next.closeTraces(); }
  } finally { await rm(userData, { recursive: true, force: true }); }
});
