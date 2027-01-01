// The server the bundled plugins share, with made-up tools.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';

const module = JSON.stringify(new URL('./serve-tools.mjs', import.meta.url).href);
const inputSchema = { type: 'object', properties: {} };
const tools = `{
  echo: { inputSchema: ${JSON.stringify(inputSchema)}, annotations: { readOnlyHint: true }, run: async () => ({ note: 'key made-up-key' }) },
  fail: { inputSchema: ${JSON.stringify(inputSchema)}, run: async () => { throw new Error('Pick a room. made-up-key'); } },
  wait: { inputSchema: ${JSON.stringify(inputSchema)}, run: (_, signal) => new Promise((resolve) => {
    signal.addEventListener('abort', () => { console.error('stopped'); resolve({}); });
    console.error('waiting');
  }) },
}`;

function server(t, options) {
  const code = `const { serveTools } = await import(${module}); await serveTools({ tools: ${tools}, server: ${JSON.stringify(options)} });`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['pipe', 'pipe', 'pipe'] });
  const closed = once(child, 'close');
  t.after(async () => { child.stdin.end(); await closed; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const log = createInterface({ input: child.stderr })[Symbol.asyncIterator]();
  const send = (message) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  const request = async (method, params) => {
    send({ id: 1, method, params });
    return JSON.parse((await lines.next()).value).result;
  };
  return { child, closed, send, request, call: (name) => request('tools/call', { name, arguments: {} }), log: async () => (await log.next()).value };
}

test('tools are listed with the exact schema and annotations the plugin declares', async (t) => {
  const { request } = server(t);
  const { tools: [echo] } = await request('tools/list', {});
  assert.deepEqual(echo.inputSchema, inputSchema);
  assert.deepEqual(echo.annotations, { readOnlyHint: true });
});

test('a result comes back as text and data, and a failure keeps its own words', async (t) => {
  const { call } = server(t);
  assert.deepEqual(await call('echo'), { content: [{ type: 'text', text: '{"note":"key made-up-key"}' }], structuredContent: { note: 'key made-up-key' } });
  assert.deepEqual(await call('fail'), { content: [{ type: 'text', text: 'Pick a room. made-up-key' }], isError: true });
});

test('a plugin key never leaves in a result or a failure, and cards can show the data alone', async (t) => {
  const { call } = server(t, { secret: 'made-up-key', textResult: false });
  assert.deepEqual(await call('echo'), { content: [], structuredContent: { note: 'key [redacted]' } });
  assert.deepEqual(await call('fail'), { content: [{ type: 'text', text: 'Pick a room. [redacted]' }], isError: true });
});

test('cancelling a call stops its work', async (t) => {
  const { send, log } = server(t);
  send({ id: 7, method: 'tools/call', params: { name: 'wait', arguments: {} } });
  assert.equal(await log(), 'waiting');
  send({ method: 'notifications/cancelled', params: { requestId: 7 } });
  assert.equal(await log(), 'stopped');
});

test('closing the connection stops running work and ends the process', async (t) => {
  const { child, closed, send, log } = server(t);
  send({ id: 7, method: 'tools/call', params: { name: 'wait', arguments: {} } });
  assert.equal(await log(), 'waiting');
  child.stdin.end();
  assert.equal(await log(), 'stopped');
  assert.deepEqual(await closed, [0, null]);
});
