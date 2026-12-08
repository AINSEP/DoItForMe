import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerVaultStorageChecks } from '@difm/secrets-vault/testing';
import { createMcpResponseGuard } from './composition/bridges/extensions-adapters.ts';
import { createDesktopSecrets } from './composition/bridges/vault-runtime.ts';

registerVaultStorageChecks(createDesktopSecrets);

void test('bound stdio errors redact even short secret values', async () => {
  const token = 'x!z';
  const session = createMcpResponseGuard().guard({ token, session: {
    listTools: async () => [],
    close: async () => {},
    callTool: async () => { throw new Error(`MCP child exited after echoing ${token}`); },
  } });
  await assert.rejects(session.callTool({ name: 'fixture', arguments: {} }), (error: unknown) =>
    error instanceof Error && error.message.includes('[REDACTED:exact_secret]') && !error.message.includes(token));
});
