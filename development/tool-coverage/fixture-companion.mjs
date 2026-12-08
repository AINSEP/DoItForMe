// Stdio-only fixture. There is no actual Chrome session or tab control.
import { createInterface } from 'node:readline';

const browsers = { browsers: [{ browser: 'chrome' }] };
const inventory = { content: [{ type: 'text', text: JSON.stringify(browsers) }], structuredContent: browsers };
const tools = [
  { name: 'list_connected_browsers', description: 'List the synthetic connected browsers' },
  { name: 'browser_list_tabs', description: 'Read tabs from a metadata-only fixture' },
].map((tool) => ({ ...tool, inputSchema: { type: 'object', properties: {} } }));

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  const result = method === 'initialize' ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} },
    serverInfo: { name: 'difm-coverage-companion', version: '1' } }
    : method === 'tools/list' ? { tools }
    : method === 'tools/call' && params?.name === 'list_connected_browsers' ? inventory : { content: [], isError: true };
  console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
}
