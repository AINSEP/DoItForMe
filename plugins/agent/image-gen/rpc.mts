import { createInterface } from 'node:readline';

type Arguments = Record<string, unknown>;
type Tool = {
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args: Arguments, signal: AbortSignal) => object | Promise<object>;
};

export function serve(tools: Record<string, Tool>) {
  const active = new Map<string | number, AbortController>();
  const stdin = createInterface({ input: process.stdin });
  stdin.on('close', () => { for (const call of active.values()) call.abort(); });
  stdin.on('line', async (line) => {
    let request;
    try { request = JSON.parse(line); } catch { return; }
    if (!request || typeof request !== 'object') return;
    const { id, method, params } = request;
    if (method === 'notifications/cancelled') { active.get(params?.requestId)?.abort(); return; }
    if (typeof id !== 'number' && typeof id !== 'string') return;
    const send = (reply: object) => { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...reply }) + '\n'); };
    const result = (value: object) => send({ result: value });
    if (method === 'initialize') return result({ protocolVersion: params?.protocolVersion, capabilities: { tools: {} },
      serverInfo: { name: 'agent-plugin', version: '1.0.0' } });
    if (method === 'ping') return result({});
    if (method === 'tools/list') return result({ tools: Object.entries(tools).map(([name, tool]) =>
      ({ name, description: tool.description, inputSchema: tool.inputSchema })) });
    const tool = method === 'tools/call' && Object.hasOwn(tools, params?.name) ? tools[params.name] : undefined;
    if (!tool) return send({ error: { code: -32601, message: 'Unknown method or tool.' } });
    const call = new AbortController();
    active.set(id, call);
    try {
      const value = await tool.run(params.arguments ?? {}, call.signal);
      result({ content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value });
    } catch (error) {
      result({ isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : 'The plugin request failed.' }] });
    } finally { active.delete(id); }
  });
}
