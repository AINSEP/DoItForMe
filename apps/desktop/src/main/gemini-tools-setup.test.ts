import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createAgentRuntimeBindings, createNativeAgentRuntime } from '@jini-ai/agent-runtime';
import { installOwnedJsonAgent, planAgentInstall } from '@jini-ai/mcp';
import { createAtomicWriterPort, createFileLockPort } from '@jini-ai/node-adapters/fs';
import { backupOriginalOnce, withFileLock, writeFileAtomicAsync, writeJsonFileAtomicAsync } from '@jini-ai/platform/fs';
import { bindAntigravityTools } from '../../../../plugins/agent/antigravity/workspace-tools.mts';

const launch = { command: process.execPath, args: ['/opt/Do It For Me/node_modules/@jini-ai/mcp/dist/bin/serve.js'], env: {} };
const otherProgram = (name: string) => ({ command: 'node', args: [`/opt/other-program-${name}/server.js`] });

/** A temporary home whose Antigravity config already holds other programs' servers, one under `jini`. */
async function machine(context: TestContext, { disabled }: { disabled: boolean }) {
  const home = await mkdtemp(join(tmpdir(), 'difm-gemini-'));
  const previous = process.env['HOME'];
  process.env['HOME'] = home;
  context.after(async () => { process.env['HOME'] = previous; await rm(home, { recursive: true, force: true }); });
  const config = join(home, '.gemini', 'config', 'mcp_config.json');
  const others = Object.fromEntries(['jini', 'search', 'files', 'notes'].map((name) => [name, { ...otherProgram(name), ...(disabled && { disabled: true }) }]));
  await mkdir(dirname(config), { recursive: true });
  await writeFile(config, JSON.stringify({ mcpServers: others }));
  const runtime = createNativeAgentRuntime({ env: { HOME: home } }, { appDataDir: home });
  context.after(() => runtime.dispose({}));
  const files = { fileLock: createFileLockPort({ withFileLock }), writer: createAtomicWriterPort({ writeFileAtomicAsync, writeJsonFileAtomicAsync, backupOriginalOnce }) };
  const bindings = createAgentRuntimeBindings({ runtime });
  const tools = bindAntigravityTools({ home, launch, files, setupHint: '', bindings,
    mcpInstaller: { installOwnedJsonAgent, planAgentInstall } });
  const read = async (path: string) => JSON.parse(await readFile(path, 'utf8')) as { mcpServers: Record<string, unknown>; permissions: { allow: string[] } };
  return { tools, others, bindings, files, path: config, config: () => read(config), settings: () => read(join(home, '.gemini', 'antigravity-cli', 'settings.json')) };
}

test('setup uses a name of our own when another program already holds "jini"', async (context) => {
  const { tools, others, config, settings } = await machine(context, { disabled: true });
  assert.equal(await tools.status(), 'setup-required');
  assert.equal(await tools.setup(), 'ready');
  const { mcpServers } = await config();
  for (const [name, entry] of Object.entries(others)) assert.deepEqual(mcpServers[name], entry, `${name} is left as it was`);
  assert.deepEqual(mcpServers['difm'], { command: launch.command, args: launch.args });
  assert.deepEqual((await settings()).permissions.allow, ['mcp(difm/*)']);
});

test('setup is saved and says other servers are on, without changing them', async (context) => {
  const { tools, others, config } = await machine(context, { disabled: false });
  assert.equal(await tools.setup(), 'conflict');
  const { mcpServers } = await config();
  for (const [name, entry] of Object.entries(others)) assert.deepEqual(mcpServers[name], entry);
  assert.equal(await tools.status(), 'conflict');
});

test('another Jini app keeps its "jini" bridge, and each run grants the server we installed', async (context) => {
  const { tools, config, settings, path, bindings, files } = await machine(context, { disabled: true });
  const sibling = { command: 'node', args: ['/opt/sibling-app/node_modules/@jini-ai/mcp/dist/bin/serve.js'], disabled: true };
  await writeFile(path, JSON.stringify({ mcpServers: { jini: sibling } }));
  assert.equal(await tools.setup(), 'ready');
  assert.deepEqual((await config()).mcpServers['jini'], sibling);
  const def = bindings.defs.get({ id: 'antigravity' })!;
  // The daemon asks for `jini` on every bridged run.
  await tools.bindBridge(bindings).strategies.for({ def }).mcpBridge!.prepare({ delivery: { kind: 'env-passthrough' }, serverName: 'jini', ...files });
  assert.deepEqual((await settings()).permissions.allow, ['mcp(difm/*)']);
});
