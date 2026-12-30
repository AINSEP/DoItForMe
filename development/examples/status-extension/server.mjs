import { servePluginStdio } from '@jini-ai/mcp/plugin-stdio';

await servePluginStdio({
  serverInfo: { name: 'example-status', version: '1.0.0' },
  tools: {
    read_status: {
      description: 'Read the example status.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false },
      run: () => ({ status: 'ready' }),
    },
  },
});
