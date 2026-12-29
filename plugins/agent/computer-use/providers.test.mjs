import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { driverEnv, providers } from './providers.mjs';

// A stand-in for `cua-driver mcp`: a shebang script, so these run where the app's CI runs, not on Windows.
const skip = process.platform === 'win32';
const fake = `#!${process.execPath}
const out = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n');
const rows = [
  { element_index: 0, element_token: 'window', role: 'AXWindow', depth: 0 },
  { element_index: 1, element_token: 'secret', role: 'AXSecureTextField', value: 'hunter2', depth: 1, enabled: true, in_web_content: true },
  { element_index: 2, element_token: 'pass', role: 'Edit', is_password: true, value: 'hunter3', depth: 1 },
];
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  if (method === 'initialize') return out(id, { serverInfo: { name: 'cua-driver' }, capabilities: { tools: {} } });
  if (method === 'tools/list') return out(id, { tools: ['check_permissions', 'list_apps', 'list_windows', 'get_window_state', 'click'].map((name) => ({ name })) });
  const { name, arguments: args } = params;
  const reply = (structuredContent) => out(id, { structuredContent, content: [] });
  if (name === 'check_permissions') return reply({ accessibility: true, screen_recording: true });
  if (name === 'list_apps') return reply({ apps: [{ running: true, pid: 4, name: 'Writer', bundle_id: 'com.example.writer' },
    { running: true, pid: 5, name: 'No identity' }, { running: true, pid: ${process.pid}, name: 'Host', bundle_id: 'host' }] });
  if (name === 'list_windows') return reply({ windows: [{ pid: 4, window_id: 9, is_on_screen: true, layer: 0 }] });
  if (name === 'get_window_state') return reply({ pid: 4, window_id: 9, snapshot_id: 's', elements: rows, truncated: process.env.HOME === 'cut',
    nodes_pending: 0, elements_complete: true });
  return reply({ effect: 'unverifiable' });
});
`;

async function driver(context, home = 'whole') {
  const directory = await mkdtemp(path.join(tmpdir(), 'difm-cua-'));
  const command = path.join(directory, 'cua-driver');
  await writeFile(command, fake);
  await chmod(command, 0o700);
  const opened = providers[0].create({ env: driverEnv({ ...process.env, HOME: home }, undefined), command });
  context.after(async () => { opened.close(); await rm(directory, { recursive: true, force: true }); });
  return opened;
}

test('the driver process gets no host secrets', () => {
  assert.deepEqual(driverEnv({ Path: '/bin', HOME: '/home', ANTHROPIC_API_KEY: 'x', DIFM_VAULT_KEY: 'y' }, undefined),
    { HOME: '/home', PATH: '/bin' });
});

test('the app itself and apps without an identity are never listed', { skip }, async (context) => {
  const apps = await (await driver(context)).listApps(AbortSignal.timeout(10_000));
  assert.deepEqual(apps.map(({ name }) => name), ['Writer']);
});

test('password values are never read, a cut tree is incomplete, and unverified input fails', { skip }, async (context) => {
  const signal = AbortSignal.timeout(20_000);
  for (const home of ['whole', 'cut']) {
    const opened = await driver(context, home);
    const [{ id: app }] = await opened.listApps(signal);
    const target = { app, window: '9' };
    const snapshot = await opened.snapshot(target, signal);
    assert.equal(snapshot.complete, home === 'whole');
    assert.equal(JSON.stringify(snapshot).includes('hunter'), false);
    assert.deepEqual(snapshot.elements.map((element) => element.protected), [false, true, true]);
    await assert.rejects(opened.act(target, { kind: 'click', target: { kind: 'element', id: 'window' } }, signal), /could not verify/u);
  }
});
