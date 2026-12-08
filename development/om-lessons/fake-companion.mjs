// Stdio-only MCP metadata. No tabs, browser control or external connections.
import { createInterface } from 'node:readline';
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  const result = method === 'initialize' ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} },
    serverInfo: { name: 'om-timing-companion', version: '1' } }
    : method === 'tools/list' ? { tools: [{ name: 'browser_list_tabs', description: 'OM timing fixture metadata only',
      inputSchema: { type: 'object', properties: {} } }] } : { content: [], isError: true };
  console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
}
