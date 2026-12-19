import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { createExternalMcp } from './external-mcp.ts';
import { fingerprintTool } from './external-mcp-connection.ts';
import type { ExternalMcpStore, McpSource } from './external-mcp-store.ts';

const tool = (index: number): RemoteToolDescriptor => ({
  name: `fixture_tool_${index}`,
  description: index === 0 ? 'd'.repeat(500) : `Fixture tool ${index}.`,
  inputSchema: { type: 'object', properties: { value: { type: 'string' } }, required: [], additionalProperties: false, examples: [{ value: `v${index}` }] },
  annotations: { readOnlyHint: true, destructiveHint: false },
});

function fixtureStore() {
  const sources: McpSource[] = [{ id: 'fixture', config: { label: 'Fixture', transport: 'stdio', command: 'node', args: [] } }];
  const catalogs = new Map<string, { tools: RemoteToolDescriptor[]; verifiedAt: string }>();
  const grants = new Map<string, Map<string, { mode: 'read' | 'write'; fingerprint: string }>>();
  const store: ExternalMcpStore = {
    list: () => sources,
    add: (source) => { sources.push(source); },
    remove: ({ id }) => { const index = sources.findIndex((source) => source.id === id); if (index >= 0) sources.splice(index, 1); },
    catalog: ({ id }) => catalogs.get(id),
    saveCatalog: ({ id, tools, verifiedAt }) => { catalogs.set(id, { tools: [...tools], verifiedAt }); },
    grants: ({ id }) => grants.get(id) ?? new Map(),
    setGrant: ({ id, tool, grant, fingerprint }) => {
      const server = grants.get(id) ?? new Map();
      if (grant) server.set(tool, { mode: grant, fingerprint });
      else server.delete(tool);
      grants.set(id, server);
    },
  };
  return store;
}

test('a 300-tool catalog is kept whole; grants still select exactly 250 and descriptions are not clipped', async () => {
  const tools = Array.from({ length: 300 }, (_, index) => tool(index));
  const store = fixtureStore();
  const mcp = createExternalMcp({ store, connect: (async () => ({
    listTools: async () => tools, callTool: async () => ({ content: [] }), close: async () => {},
  })) as never });
  await mcp.check({ id: 'fixture' });
  assert.equal(mcp.catalog({ id: 'fixture' })?.tools.length, 300);
  assert.equal(store.catalog({ id: 'fixture' })?.tools.length, 300);
  assert.equal(mcp.list()[0]?.tools[0]?.description.length, 500);
  for (const item of tools.slice(0, 250)) {
    store.setGrant({ id: 'fixture', tool: item.name, grant: 'read', fingerprint: fingerprintTool({ tool: item }) });
  }
  const catalog = mcp.catalog({ id: 'fixture' });
  assert.ok(catalog);
  assert.equal(catalog.tools.filter((item) => catalog.grantFor(item)).length, 250);
});
