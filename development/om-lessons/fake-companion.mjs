// Stdio-only MCP metadata. No tabs, browser control or external connections.
import { createInterface } from 'node:readline';
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  const result = method === 'initialize' ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} },
    serverInfo: { name: 'om-timing-companion', version: '1' } }
    : method === 'tools/list' ? { tools: [{ name: 'browser_list_tabs', description: 'Test fixture MCP tool that advertises browser_list_tabs in tools/list and returns an empty error result on every call.\nUse when: Running a timing test or fixture that needs a stdio MCP server exposing browser_list_tabs metadata without opening a browser.\nDon\'t use when: Real browser tab data is needed — this fixture defines no other tools and never connects to a browser.\nArguments: None (empty object {}; any passed properties are ignored).\nReturns: JSON-RPC result { content: [], isError: true } for every tools/call invocation.\nSide effects: None (stdio-only test fixture; makes no browser or network connections).\nFails when: Always returns isError: true with empty content when called; throws if stdin receives malformed JSON.\nKeywords: timing fixture mcp, fake browser companion, dummy list tabs tool. Examples: "List tools from the om-timing-companion fixture"; "Verify browser_list_tabs metadata in the stdio timing fixture".',
      inputSchema: { type: 'object', properties: {} } }] } : { content: [], isError: true };
  console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
}
