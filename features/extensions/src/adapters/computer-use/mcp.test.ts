import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { openComputerMcp } from './mcp.ts';

test('the local MCP connection needs its token, refuses browser origins and runs only computer tools', async (context) => {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-mcp-'));
  const calls: string[] = [];
  const endpoint = await openComputerMcp({ userData, script: 'server.mjs', run: async (name) => { calls.push(name); return {}; } });
  context.after(async () => { await endpoint.close(); await rm(userData, { recursive: true, force: true }); });
  const { args } = JSON.parse(endpoint.config).mcpServers['computer-use'];
  const { port, token } = JSON.parse(await readFile(args[2], 'utf8'));
  const call = async (headers: Record<string, string>, tool = 'computer_list_apps') => (await fetch(`http://127.0.0.1:${port}/call`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ tool, arguments: {} }),
  })).status;
  const authorization = 'Bearer ' + token;
  assert.equal(await call({}), 404);
  assert.equal(await call({ authorization: 'Bearer ' + '0'.repeat(64) }), 404);
  assert.equal(await call({ authorization, origin: 'https://site.test' }), 404);
  assert.equal(await call({ authorization }, 'shell'), 400);
  assert.equal(await call({ authorization }), 200);
  assert.deepEqual(calls, ['list_apps']);
});
