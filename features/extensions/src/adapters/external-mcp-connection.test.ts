import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindMcpConnection, stdioConnectTimeoutMs } from './external-mcp-connection.ts';
import { mcpLimits } from '../core/mcp-limits.ts';

function capture() {
  const seen: { connectTimeoutMs: number; launch: unknown }[] = [];
  const session = { listTools: async () => [], callTool: async () => ({}), close: async () => {} };
  const connect = (() => async ({ connection }: { connection: { launch: unknown; config: { connectTimeoutMs: number } } }) => {
    seen.push({ connectTimeoutMs: connection.config.connectTimeoutMs, launch: connection.launch });
    return session;
  }) as never;
  return { seen, open: bindMcpConnection({ appVersion: '1' }, { connect }) };
}

test('stdio servers get time to start (npx -y resolves the package first); HTTP keeps the short budget', async () => {
  const { seen, open } = capture();
  await open({ id: 's', config: { label: 'Everything', transport: 'stdio', command: 'npx', args: ['-y', 'pkg'] } } as never);
  await open({ id: 'h', config: { label: 'Remote', transport: 'http', url: 'https://example.com/mcp' } } as never);
  assert.equal(seen[0]?.connectTimeoutMs, stdioConnectTimeoutMs);
  assert.ok(stdioConnectTimeoutMs >= 30_000);
  assert.equal(seen[1]?.connectTimeoutMs, mcpLimits.connectTimeoutMs);
});
