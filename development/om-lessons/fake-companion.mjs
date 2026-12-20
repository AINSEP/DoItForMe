// Stdio-only MCP metadata. No tabs, browser control or external connections.
import { createInterface } from 'node:readline';
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  const result = method === 'initialize' ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} },
    serverInfo: { name: 'om-timing-companion', version: '1' } }
    : method === 'tools/list' ? { tools: [{ name: 'browser_list_tabs', description: 'Advertise a browser_list_tabs MCP tool without returning tab data.\nUse when: A timing fixture needs an MCP server that lists a browser_list_tabs tool without connecting to a browser.\nDon\'t use when: Real tab metadata is needed — this fixture defines no other tools and returns an error with empty content for every call.',
      inputSchema: { type: 'object', properties: {} } }] } : { content: [], isError: true };
  console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
}
