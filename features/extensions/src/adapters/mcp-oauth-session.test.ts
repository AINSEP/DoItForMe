import assert from 'node:assert/strict';
import { test } from 'node:test';
import { knownSecretValues, redactSecrets } from '@difm/contracts';
import { bindMcpOAuth } from './external-mcp-oauth.ts';
import { bindBundledStdioOAuth } from './plugins/bundled-stdio-oauth.ts';

type Tokens = { accessToken: string; refreshToken?: string };
type Redeem = (input: { issuance: object; refreshToken: string }) => Promise<Tokens>;

const url = 'https://mcp.example.test/';
const tokenEndpoint = 'https://oauth.example.test/token';
const managed = { id: 'mail', pluginId: 'mail', config: { transport: 'stdio' as const, command: 'node', args: [] },
  managedStdio: { oauth: { authorizationEndpoint: 'https://oauth.example.test/authorize', tokenEndpoint, scopes: [], clientSecretLabel: 'Mail' } } };

/** Both transports over one vault stub: `grant` answers a read of the saved sign-in. */
function connections(grant: (redeem: Redeem) => Promise<Tokens>, renewed = '') {
  const ports = {
    vault: { configured: () => true, useGrant: async ({ redeem }: { redeem: Redeem }) => ({ kind: 'verified', tokens: await grant(redeem) }) },
    fetch: async () => Response.json({ access_token: `${renewed}-access`, refresh_token: `${renewed}-refresh`, token_type: 'Bearer', expires_in: 300 }),
    declarations: () => [{ pluginId: 'notes', endpoint: url, origins: ['https://oauth.example.test'], readTools: [] }], confirmCall: () => async () => true,
  };
  const http = bindMcpOAuth(ports as unknown as Parameters<typeof bindMcpOAuth>[0]);
  const stdio = bindBundledStdioOAuth(ports as unknown as Parameters<typeof bindBundledStdioOAuth>[0]);
  const source = { id: 'notes', pluginId: 'notes', config: { transport: 'http', url } };
  return {
    http: () => http.bearerFor!(source as never)!({ url } as never),
    stdio: () => stdio.bearer(managed as never),
  };
}

for (const transport of ['http', 'stdio'] as const) {
  test(`a ${transport} server's saved sign-in is hidden from logs and chat`, async () => {
    const saved = `saved-access-${transport}-52`;
    assert.equal(await connections(async () => ({ accessToken: saved }))[transport](), saved);
    assert.doesNotMatch(redactSecrets({ input: `sent ${saved}` }), new RegExp(saved, 'u'));
  });

  test(`a ${transport} server's renewed sign-in is hidden even when it cannot be saved`, async () => {
    const renewed = `renewed-${transport}-93`;
    const open = connections(async (redeem) => {
      await redeem({ issuance: { tokenEndpoint, client: { clientId: 'app', authMethod: 'none' }, resource: null }, refreshToken: 'old' });
      throw new Error('The sign-in could not be saved.');
    }, renewed);
    await open[transport]();
    assert.ok(knownSecretValues().includes(`${renewed}-access`));
    assert.ok(knownSecretValues().includes(`${renewed}-refresh`));
  });
}
