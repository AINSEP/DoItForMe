// A synthetic OpenCode CLI. It only uses the loopback MCP server in this run's isolated configuration.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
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

async function turn(prompt, session = {}) {
  const request = /tool-coverage fixture ([a-f0-9-]{36})/u.exec(prompt);
  assert(request, 'Expected a tool coverage fixture turn');
  const dir = join(root, request[1]);
  const config = readConfig();
  await writeFile(join(dir, 'launch.json'), JSON.stringify({ args, home: process.env.HOME,
    enabled: config.enabled_providers, permission: config.permission, ...session }));
  const rpc = await connect(config);
  const { tools } = await rpc('tools/list', {});
  await publish(join(dir, 'mcp.json'), { names: tools.map(({ name }) => name) });
  for (let n = 0; ; n++) {
    const call = await waitForJson(join(dir, n + '-call.json'), 50_000);
    if (call.end) break;
    try { await publish(join(dir, n + '-result.json'), { result: await rpc('tools/call', call) }); }
    catch (error) { await publish(join(dir, n + '-result.json'), { error: error.message }); }
  }
}

const readConfig = () => JSON.parse(process.env.OPENCODE_CONFIG_CONTENT ?? '{}');
const reply = 'Synthetic tool coverage fixture finished.';

async function run() {
  let prompt = '';
  for await (const chunk of process.stdin) prompt += chunk;
  await turn(prompt);
  send({ type: 'step_start', sessionID, part: { type: 'step-start' } });
  send({ type: 'text', sessionID, part: { type: 'text', text: reply } });
  send({ type: 'step_finish', sessionID, part: { type: 'step-finish', tokens: { input: 1, output: 1 } } });
}

// The live chat form. Like OpenCode, it loads the configured plugins while it opens the session;
// Jini refuses the run when its delete approval plugin does not report in.
async function providerRefused() {
  const settings = await readFile(join(root, 'provider.json'), 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!settings) return false;
  const response = await fetch('http://127.0.0.1:' + Number(JSON.parse(settings).port) + '/cli', {
    method: 'POST', headers: { Authorization: 'Bearer ' + process.env.OPENCODE_API_KEY },
  });
  return response.status === 401;
}

async function acp() {
  const model = 'opencode/coverage-free';
  const session = {};
  for await (const line of createInterface({ input: process.stdin })) {
    const { id, method, params } = JSON.parse(line);
    if (id === undefined || !method) continue;
    let result = {};
    if (method === 'initialize') result = { protocolVersion: 1, agentCapabilities: { loadSession: true, mcpCapabilities: { http: true } } };
    else if (method === 'session/new' || method === 'session/load') {
      const config = readConfig();
      for (const url of config.plugin ?? []) await (await (await import(url)).default({ directory: process.cwd() })).config?.(config);
      session.opened = method;
      result = { sessionId: sessionID, models: { currentModelId: 'opencode/other', availableModels: [model, 'opencode/coverage-paid'].map(modelId => ({ modelId, name: modelId })) } };
    } else if (method === 'session/set_model') session.model = params.modelId;
    else if (method === 'session/prompt') {
      if (await providerRefused()) {
        send({ jsonrpc: '2.0', id, error: { code: -32000, message: 'HTTP 401 Invalid API key' } });
        continue;
      }
      await turn(params.prompt.map((part) => part.text ?? '').join('\n'), session);
      send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: sessionID,
        update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: reply } } } });
      result = { stopReason: 'end_turn' };
    }
    send({ jsonrpc: '2.0', id, result });
  }
}

if (args.includes('--version')) console.log('1.18.31');
else if (args[0] === 'models') console.log('opencode/coverage-free\nopencode/coverage-paid');
else if (args[0] === 'debug') console.log('{}');
else if (args.includes('--help')) console.log('opencode run [message..]');
else if (args[0] === 'run') await run();
else if (args[0] === 'acp') await acp();
