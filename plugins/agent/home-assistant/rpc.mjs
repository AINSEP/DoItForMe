import { createInterface } from 'node:readline';

export function serve(tools) {
  const input = createInterface({ input: process.stdin });
  const active = new Map();
  const token = process.env.DIFM_PLUGIN_API_KEY;
  const scrub = (_, value) => token && typeof value === 'string' ? value.replaceAll(token, '[redacted]') : value;
  const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }, scrub) + '\n');
  input.on('close', () => { for (const controller of active.values()) controller.abort(); });
  input.on('line', async (line) => {
    let request;
    try { request = JSON.parse(line); } catch { return; }
    if (request.method === 'notifications/cancelled') {
      active.get(request.params?.requestId)?.abort();
      return;
    }
    const { id, method, params } = request;
    if (id === undefined) return;
    if (method === 'initialize') return reply(id, {
      protocolVersion: params.protocolVersion, capabilities: { tools: {} },
      serverInfo: { name: 'home-assistant', version: '1.0.0' },
    });
    if (method === 'ping') return reply(id, {});
    if (method === 'tools/list') return reply(id, { tools: Object.entries(tools).map(([name, { run, ...tool }]) => ({ name, ...tool })) });
    const tool = method === 'tools/call' && Object.hasOwn(tools, params?.name) && tools[params.name];
    if (!tool) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Unknown method or tool.' } }) + '\n');
      return;
    }
    const controller = new AbortController();
    active.set(id, controller);
    try {
      const result = await tool.run(params.arguments ?? {}, controller.signal);
      reply(id, { content: [], structuredContent: result });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The request failed.';
      reply(id, { isError: true, content: [{ type: 'text', text: message }] });
    } finally {
      active.delete(id);
    }
  });
}
