import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { watchHost } from './host-start.mjs';

const host = (t, script) => {
  const child = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => child.kill('SIGKILL'));
  return watchHost(child);
};
const url = 'http://localhost:1';

test('a listening host counts as started', async (t) => {
  await host(t, `console.log('listening at ${url}'); setInterval(() => {}, 1000)`).started(url);
});

test('a crashed host reports its exit code and last output without secrets', async (t) => {
  const secret = 'sk-ant-api03-' + 'a1B2'.repeat(24);
  const crashed = host(t, `console.log('booting'); console.error('boom ${secret}'); process.exitCode = 3`);
  await assert.rejects(crashed.started(url), ({ message }) => {
    assert.match(message, /it exited after \d+ ms \(exit code 3, signal null\)/u);
    assert.match(message, /Last stdout:\nbooting\nLast stderr:\nboom /u);
    assert.ok(!message.includes(secret));
    return true;
  });
});

test('a slow host reports how long it was given', async (t) => {
  await assert.rejects(host(t, 'setInterval(() => {}, 1000)').started(url, 200),
    /it was still running after 200 ms\.\nLast stdout:\n\(nothing\)\nLast stderr:\n\(nothing\)/u);
});

test('stop waits for the host to drain its work and output', async (t) => {
  const running = host(t, `
    process.on('SIGTERM', () => setTimeout(() => {
      console.error('shutdown complete');
      process.exit(0);
    }, 50));
    console.log('listening at ${url}');
    setInterval(() => {}, 1000);
  `);
  await running.started(url);
  await running.stop();
  assert.match(running.errors(), /shutdown complete/u);
});

test('stop reports a host that cannot shut down', async (t) => {
  const running = host(t, `
    process.on('SIGTERM', () => {});
    console.log('listening at ${url}');
    setInterval(() => {}, 1000);
  `);
  await running.started(url);
  await assert.rejects(running.stop({ graceMs: 100 }), /did not stop within 100 ms/u);
});
