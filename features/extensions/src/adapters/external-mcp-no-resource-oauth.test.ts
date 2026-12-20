import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { createSqliteMcpOAuthVault } from '@difm/mcp-oauth/sqlite';
import { AesGcmSecretSealer, FixedRootKeyKeyring } from '@jini-ai/platform/secrets';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';
import type { OAuthTokenSet } from '@jini-ai/oauth';
import { bindMcpOAuth } from './external-mcp-oauth.ts';

const issuer = 'https://auth.example.test';
const origin = 'https://mcp.example.test';
const tokenEndpoint = issuer + '/token';
const endpoint = origin + '/mcp';
const otherEndpoint = origin + '/other';
const resourceMetadata = origin + '/.well-known/oauth-protected-resource/mcp';
const issuerMetadata = issuer + '/.well-known/oauth-authorization-server';
const tokens: OAuthTokenSet = { accessToken: 'fixture-access', refreshToken: 'fixture-refresh', expiresAt: null, scopes: ['read'], tokenType: 'Bearer' };
const source = (url: string) => ({ id: url, pluginId: 'fixture', config: { transport: 'http' as const, url, label: 'Fixture' } });

async function fixture(t: TestContext, discover: (url: string, body: BodyInit | null | undefined) => Response, storedTokens = tokens) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE mcp_oauth_vault (binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL) STRICT');
  const keyring = new FixedRootKeyKeyring({ hex: '12'.repeat(32), hkdfSalt: 'fixture' });
  const sealer = new AesGcmSecretSealer({ keyring });
  const vault = createSqliteMcpOAuthVault({ db, workspaceId: 'fixture', keyring, sealer });
  const insert = db.prepare('INSERT INTO mcp_oauth_vault VALUES (?, ?, 1)');
  for (const binding of [endpoint, otherEndpoint]) {
    const plaintext = JSON.stringify({
      client: { clientId: 'fixture-client', clientSecret: 'fixture-secret', authMethod: 'client_secret_post' }, tokenEndpoint, tokens: storedTokens,
    });
    const aad = buildVaultAad({
      workspaceId: 'fixture', ownerKey: 'desktop-mcp-oauth', kind: 'mcp-auth', principalId: null, id: binding, binding,
    });
    const sealed = await sealer.seal({ plaintext, key: await keyring.activeKey({}), aad });
    insert.run(binding, JSON.stringify(sealed));
  }
  const requests: string[] = [];
  const oauth = bindMcpOAuth({
    vault, openBrowser: async () => { assert.fail('unexpected browser sign-in'); },
    fetch: async (input, options) => {
      const url = String(input);
      requests.push(url);
      return discover(url, options?.body);
    },
    declarations: () => [endpoint, otherEndpoint].map((url) => ({
      endpoint: url, pluginId: 'fixture', origins: [origin, issuer], readTools: [], confirmation: 'Confirm',
      label: 'Fixture', title: 'Fixture', description: '',
      registration: {
        issuer, authorizationEndpoint: issuer + '/authorize', tokenEndpoint, scopes: ['read'],
        clientIdTarget: 'client-id', clientSecretTarget: 'client-secret', authMethod: 'client_secret_post',
      },
    })),
    resolveClientField: async () => assert.fail('legacy cutover must use the sealed client'), confirmCall: () => async () => assert.fail('unexpected confirmation'),
  });
  t.after(() => oauth.close());
  const row = () => db.prepare('SELECT envelope, revision FROM mcp_oauth_vault WHERE binding = ?').get(endpoint);
  return { vault, oauth, requests, row, bearer: () => oauth.bearerFor(source(endpoint))?.({ url: endpoint }) };
}

function metadata(url: string, discoveredEndpoint = tokenEndpoint) {
  assert.ok([resourceMetadata, issuerMetadata].includes(url), 'unexpected OAuth request');
  return url === resourceMetadata
    ? Response.json({ resource: endpoint, authorization_servers: [issuer] })
    : Response.json({ issuer, token_endpoint: discoveredEndpoint });
}

test('migrates an expired static grant without a resource and refreshes without adding one', async (t) => {
  const expired = { ...tokens, expiresAt: '2000-01-01T00:00:00Z' };
  const { oauth, requests, row, bearer } = await fixture(t, (url, body) => {
    if (url !== tokenEndpoint) return metadata(url);
    const form = new URLSearchParams(String(body));
    assert.equal(form.get('refresh_token'), 'fixture-refresh');
    assert.equal(form.has('resource'), false);
    return Response.json({ access_token: 'rotated-access', token_type: 'Bearer', expires_in: 3600 });
  }, expired);
  const original = row();
  assert.equal(await bearer(), 'rotated-access');
  assert.equal(await bearer(), 'rotated-access');
  assert.equal(oauth.configured?.(source(endpoint)), true);
  assert.notEqual(row()?.envelope, original?.envelope);
  assert.deepEqual(requests, [resourceMetadata, issuerMetadata, tokenEndpoint]);
});

test('blocks only the server whose discovered token endpoint differs and retains the sealed grant', async (t) => {
  const { oauth, requests, row, bearer } = await fixture(t, (url) => metadata(url, tokenEndpoint + '/'));
  const original = row();
  assert.equal(await bearer(), undefined);
  assert.equal(oauth.configured?.(source(endpoint)), false);
  assert.equal(oauth.configured?.(source(otherEndpoint)), true);
  assert.ok(original);
  assert.equal(row()?.envelope, original.envelope);
  assert.equal(await bearer(), undefined);
  assert.deepEqual(requests, [resourceMetadata, issuerMetadata]);
});

test('uses the legacy login during a discovery outage and migrates on a later use', async (t) => {
  let unavailable = true;
  const { oauth, requests, row, bearer } = await fixture(t, (url) =>
    unavailable ? new Response(null, { status: 503 }) : metadata(url));
  const original = row();
  assert.equal(await bearer(), tokens.accessToken);
  assert.equal(oauth.configured?.(source(endpoint)), true);
  assert.deepEqual(row(), original);
  assert.deepEqual(requests, [resourceMetadata]);

  unavailable = false;
  assert.equal(await bearer(), tokens.accessToken);
  assert.notEqual(row()?.envelope, original?.envelope);
  assert.deepEqual(requests, [resourceMetadata, resourceMetadata, issuerMetadata]);
});
