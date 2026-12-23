import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindPrepareRun } from './service.ts';

type Deps = Parameters<typeof bindPrepareRun>[0];
const launch = { command: '/unused', args: ['/unused', 'mcp'] as [string, 'mcp'] };
const failure = new Error('companion failed');

async function prepare({ read, connect = async () => { throw failure; }, signal }: {
  read: () => Promise<unknown>; connect?: () => Promise<unknown>; signal?: AbortSignal;
}) {
  const reported: unknown[] = [];
  const run = bindPrepareRun({
    companion: async () => ({ readCompanion: read }) as unknown as Awaited<ReturnType<Deps['companion']>>,
    catalog: async () => { throw failure; }, enabled: () => true,
    connect: connect as unknown as Deps['connect'], report: (error) => reported.push(error),
  });
  const input = { runId: 'run', principal: { id: 'desktop-operator', roles: ['owner'] }, scope: { browserControl: 'ainsep' as const } };
  return { result: await run(input, signal && { signal }), reported };
}

test('a failed read, connection or catalog is reported and the run goes on without browser tools', async () => {
  for (const given of [
    { read: async () => { throw failure; } },
    { read: async () => ({ error: failure }) },
    { read: async () => ({ launch }) },
    { read: async () => ({ launch }), connect: async () => ({ close: async () => {} }) },
  ]) assert.deepEqual(await prepare(given), { result: undefined, reported: [failure] });
});

test('a companion that is not installed or not running is not reported', async () => {
  assert.deepEqual(await prepare({ read: async () => ({ installed: false }) }), { result: undefined, reported: [] });
});

test('an abort is not reported', async () => {
  const stop = new AbortController();
  const connect = async () => { stop.abort(); throw failure; };
  assert.deepEqual(await prepare({ read: async () => ({ launch }), connect, signal: stop.signal }), { result: undefined, reported: [] });
});
