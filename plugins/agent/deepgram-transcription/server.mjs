import { createInterface } from 'node:readline';
import { transcribe } from './provider.mjs';

const tool = {
  name: 'transcription.transcribe',
  description: 'Transcribe a host-authorized Library blob with Deepgram.',
  inputSchema: {
    type: 'object', additionalProperties: false, required: ['file', 'name', 'mime', 'size'],
    properties: { file: { type: 'string' }, name: { type: 'string' }, mime: { type: 'string' }, size: { type: 'integer' } },
  },
};

const input = createInterface({ input: process.stdin });
const active = new Map();
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
const reply = (id, result) => send({ id, result });
input.on('close', () => { for (const controller of active.values()) controller.abort(); });
input.on('line', async (line) => {
  let request;
  try { request = JSON.parse(line); } catch { return; }
  const { id, method, params } = request ?? {};
  if (method === 'notifications/cancelled') {
    active.get(params?.requestId)?.abort();
    return;
  }
  if (id === undefined) return;
  if (method === 'initialize') return reply(id, { protocolVersion: params?.protocolVersion,
    capabilities: { tools: {} }, serverInfo: { name: 'deepgram-transcription', version: '1.0.0' } });
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: [tool] });
  if (method !== 'tools/call' || params?.name !== tool.name) {
    return send({ id, error: { code: -32601, message: 'Unknown method or tool.' } });
  }
  const controller = new AbortController();
  active.set(id, controller);
  try {
    const result = await transcribe(params.arguments ?? {}, controller.signal);
    reply(id, { content: [{ type: 'text', text: 'Transcription finished.' }], structuredContent: result });
  } catch (error) {
    reply(id, { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : 'Transcription failed.' }] });
  } finally {
    active.delete(id);
  }
});
