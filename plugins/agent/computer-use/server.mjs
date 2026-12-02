import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';

const [flag, path] = process.argv.slice(2);
const input = createInterface({ input: process.stdin });
const pending = new Map();
const versions = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
const send = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');

async function host(method, signal, body) {
  if (flag !== '--connection' || !path) throw new Error('Use the MCP configuration shown in Do It For Me Computer Use settings.');
  const { port, token } = JSON.parse(await readFile(path, { encoding: 'utf8', signal }));
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^[a-f0-9]{64}$/.test(token)) {
    throw new Error('The local Computer Use connection is invalid.');
  }
  const response = await fetch(`http://127.0.0.1:${port}/${method}`, {
    method: body ? 'POST' : 'GET', redirect: 'error', headers: {
      authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}),
    }, body: body ? JSON.stringify(body) : undefined, signal,
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'The Do It For Me host refused the computer operation.');
  return value;
}

input.on('close', () => { for (const request of pending.values()) request.abort(); });
input.on('line', async (line) => {
  if (line.length > 16_384) return;
  let request;
  try { request = JSON.parse(line); } catch { return; }
  if (!request || typeof request !== 'object') return;
  const { id, method, params } = request;
  if (method === 'notifications/cancelled') return pending.get(params?.requestId)?.abort();
  if (id === undefined || pending.has(id)) return;
  if (method === 'initialize') return send(id, { protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : versions.at(-1),
    capabilities: { tools: {} }, serverInfo: { name: 'difm-computer-use', version: '1.0.0' } });
  if (method === 'ping') return send(id, {});
  const controller = new AbortController();
  pending.set(id, controller);
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(65_000)]);
  try {
    if (method === 'tools/list') return send(id, { tools: await host('tools', signal) });
    if (method !== 'tools/call') throw new Error('Unknown MCP method.');
    const value = await host('call', signal, { tool: params?.name, arguments: params?.arguments ?? {} });
    if (Array.isArray(value?.content)) return send(id, value);
    send(id, { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value });
  } catch (error) {
    const message = error?.code === 'ENOENT' || error instanceof TypeError
      ? 'Open Do It For Me and use the current MCP configuration in Computer Use settings.' : error.message;
    if (method === 'tools/list') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32603, message } }) + '\n');
    } else send(id, { isError: true, content: [{ type: 'text', text: message }] });
  } finally {
    pending.delete(id);
  }
});
