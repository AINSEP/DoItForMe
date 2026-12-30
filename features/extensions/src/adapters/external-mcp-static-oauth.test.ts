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

async function fixture(t: TestContext, discover: (url: string) => Response, hasResource = true, storedTokens = tokens) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE mcp_oauth_vault (binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL) STRICT');
  const keyring = new FixedRootKeyKeyring({ hex: '12'.repeat(32), hkdfSalt: 'fixture' });
  const sealer = new AesGcmSecretSealer({ keyring });
  const vault = createSqliteMcpOAuthVault({ db, workspaceId: 'fixture', keyring, sealer });
  const insert = db.prepare('INSERT INTO mcp_oauth_vault VALUES (?, ?, 1)');
  for (const binding of [endpoint, otherEndpoint]) {
    const plaintext = JSON.stringify({
      client: { clientId: 'fixture-client', clientSecret: 'fixture-secret', authMethod: 'client_secret_post' }, tokenEndpoint, resource: hasResource ? binding : undefined, tokens: storedTokens,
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
    fetch: async (input) => {
      const url = String(input);
      requests.push(url);
      return discover(url);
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

test('discovers an exact legacy static endpoint and migrates the login in place', async (t) => {
  const { vault, oauth, requests, row, bearer } = await fixture(t, metadata);
  const original = row();
  assert.equal(await bearer(), tokens.accessToken);
  assert.equal(oauth.configured?.(source(endpoint)), true);
  assert.ok(Number(row()?.revision) > Number(original?.revision));
  assert.notEqual(row()?.envelope, original?.envelope);
  assert.equal(await bearer(), tokens.accessToken);
  assert.deepEqual(requests, [resourceMetadata, issuerMetadata]);
  await vault.useGrant({
    binding: endpoint, signal: new AbortController().signal, isDue: () => true,
    checkEgress: async () => {},
    redeem: async ({ issuance }) => {
      assert.deepEqual(issuance.registration, { kind: 'legacy-verified', clientKind: 'static' });
      assert.equal(issuance.client.clientId, 'fixture-client');
      assert.equal(issuance.resource, endpoint);
      return tokens;
    },
  });
});

test('keeps a mismatched legacy static row and prompts sign-in for its server only', async (t) => {
  const { oauth, requests, row, bearer } = await fixture(t, (url) => metadata(url, tokenEndpoint + '/'));
  const original = row();
  assert.equal(await bearer(), undefined);
  assert.equal(oauth.configured?.(source(endpoint)), false);
  assert.equal(oauth.configured?.(source(otherEndpoint)), true);
  assert.ok(original && original.envelope === row()?.envelope, 'the original row must be retained');
  assert.equal(await bearer(), undefined);
  assert.deepEqual(requests, [resourceMetadata, issuerMetadata]);
});

test('uses the legacy static login when discovery is unavailable and retries on next use', async (t) => {
  let unavailable = true;
  const { oauth, requests, row, bearer } = await fixture(t, (url) =>
    unavailable ? new Response(null, { status: 503 }) : metadata(url));
  const original = row();
  assert.equal(await bearer(), tokens.accessToken);
  assert.equal(oauth.configured?.(source(endpoint)), true);
  assert.ok(original && original.envelope === row()?.envelope, 'discovery failure must preserve the envelope');
  assert.deepEqual(requests, [resourceMetadata]);
  unavailable = false;
  assert.equal(await bearer(), tokens.accessToken);
  assert.ok(Number(row()?.revision) > Number(original?.revision));
  assert.deepEqual(requests, [resourceMetadata, resourceMetadata, issuerMetadata]);
});

test('preserves a legacy static grant when the host has no discovery URL or stored resource', async (t) => {
  const { vault, oauth, requests, row } = await fixture(t, metadata, false);
  const original = row();
  const result = await vault.useGrant({
    binding: endpoint,
    signal: new AbortController().signal,
    isDue: () => assert.fail('legacy grant must use compatible refresh'),
    checkEgress: async () => assert.fail('unexpected egress'),
    redeem: async () => assert.fail('unexpected redemption'),
  });
  assert.deepEqual(result, { kind: 'legacy' });
  assert.equal((await vault.read({ binding: endpoint }))?.credentials.tokens.accessToken, tokens.accessToken);
  assert.equal(oauth.configured?.(source(endpoint)), true);
  assert.ok(original && original.envelope === row()?.envelope, 'the resource-less envelope must be retained');
  assert.deepEqual(requests, []);
});

test('refreshes an expired legacy static grant during a discovery outage and migrates the rotated tokens on retry', async (t) => {
  const expired = { ...tokens, expiresAt: '2000-01-01T00:00:00Z' };
  let unavailable = true;
  const { vault, oauth, requests, row, bearer } = await fixture(t, (url) => {
    if (unavailable && url === resourceMetadata) return new Response(null, { status: 503 });
    if (url === tokenEndpoint) {
      return Response.json({
        access_token: 'fixture-rotated-access', refresh_token: 'fixture-rotated-refresh',
        token_type: 'Bearer', expires_in: 3600, scope: 'read',
      });
    }
    return metadata(url);
  }, true, expired);

  const original = row();
  assert.equal(await bearer(), 'fixture-rotated-access');
  assert.equal(oauth.configured?.(source(endpoint)), true);
  const compatible = await vault.read({ binding: endpoint });
  assert.equal(compatible?.credentials.tokens.refreshToken, 'fixture-rotated-refresh');
  assert.equal(Number(row()?.revision), Number(original?.revision) + 1);
  assert.deepEqual(requests, [resourceMetadata, tokenEndpoint]);

  unavailable = false;
  assert.equal(await bearer(), 'fixture-rotated-access');
  assert.equal(Number(row()?.revision), Number(compatible?.revision) + 1);
  assert.equal(await bearer(), 'fixture-rotated-access');
  assert.deepEqual(requests, [resourceMetadata, tokenEndpoint, resourceMetadata, issuerMetadata]);
});
