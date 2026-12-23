// A synthetic OpenCode CLI. It only uses the loopback MCP server in this run's isolated configuration.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { publish, waitForJson } from './artifacts.mjs';

const [root, ...args] = process.argv.slice(2);
const send = (frame) => console.log(JSON.stringify(frame));
const sessionID = 'ses_toolcoverage';

async function connect(config) {
  const server = Object.values(config.mcp).find(({ type }) => type === 'remote');
  const headers = { ...server.headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  let id = 0;
  async function rpc(method, params, request = true) {
    const response = await fetch(server.url, { method: 'POST', headers, signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(request ? { id: ++id } : {}) }) });
    const session = response.headers.get('mcp-session-id');
    if (session) headers['Mcp-Session-Id'] = session;
    const body = await response.text();
    assert(response.ok, 'Fixture MCP HTTP ' + response.status);
    if (!body) return;
    const decoded = JSON.parse(body.split('\n').find((line) => line.startsWith('data: '))?.slice(6) ?? body);
    if (decoded.error) throw new Error(JSON.stringify(decoded.error));
    return decoded.result;
  }
  await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'difm-coverage', version: '1' } });
  await rpc('notifications/initialized', {}, false);
  return rpc;
}

async function run() {
  let prompt = '';
  for await (const chunk of process.stdin) prompt += chunk;
  const request = /tool-coverage fixture ([a-f0-9-]{36})/u.exec(prompt);
  assert(request, 'Expected a tool coverage fixture turn');
  const dir = join(root, request[1]);
  const config = JSON.parse(process.env.OPENCODE_CONFIG_CONTENT);
  await writeFile(join(dir, 'launch.json'), JSON.stringify({ args, home: process.env.HOME,
    enabled: config.enabled_providers, permission: config.permission }));
  const rpc = await connect(config);
  const { tools } = await rpc('tools/list', {});
  await publish(join(dir, 'mcp.json'), { names: tools.map(({ name }) => name) });
  for (let n = 0; ; n++) {
    const call = await waitForJson(join(dir, n + '-call.json'), 50_000);
    if (call.end) break;
    try { await publish(join(dir, n + '-result.json'), { result: await rpc('tools/call', call) }); }
    catch (error) { await publish(join(dir, n + '-result.json'), { error: error.message }); }
  }
  send({ type: 'step_start', sessionID, part: { type: 'step-start' } });
  send({ type: 'text', sessionID, part: { type: 'text', text: 'Synthetic tool coverage fixture finished.' } });
  send({ type: 'step_finish', sessionID, part: { type: 'step-finish', tokens: { input: 1, output: 1 } } });
}

if (args.includes('--version')) console.log('1.18.31');
else if (args[0] === 'models') console.log('opencode/coverage-free');
else if (args[0] === 'debug') console.log('{}');
else if (args.includes('--help')) console.log('opencode run [message..]');
else if (args[0] === 'run') await run();
