import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { createSqliteMcpOAuthVault } from '@difm/mcp-oauth/sqlite';
import { AesGcmSecretSealer, FixedRootKeyKeyring } from '@jini-ai/platform/secrets';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';
import { bindMcpOAuth } from './external-mcp-oauth.ts';

const issuer = 'https://auth.example.test';
const origin = 'https://mcp.example.test';
const tokenEndpoint = issuer + '/token';
const endpoint = origin + '/mcp';
const otherEndpoint = origin + '/other';
const userEndpoint = origin + '/user';
const resourceMetadata = origin + '/.well-known/oauth-protected-resource/mcp';
const issuerMetadata = issuer + '/.well-known/oauth-authorization-server';
const tokens = { accessToken: 'fixture-access', refreshToken: 'fixture-refresh', expiresAt: null, scopes: ['read'], tokenType: 'Bearer' };
const source = (url: string) => ({ id: url, pluginId: 'fixture', config: { transport: 'http' as const, url, label: 'Fixture' } });

async function fixture(t: TestContext, discover: (url: string) => Response) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE mcp_oauth_vault (binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL) STRICT');
  const keyring = new FixedRootKeyKeyring({ hex: '12'.repeat(32), hkdfSalt: 'fixture' });
  const sealer = new AesGcmSecretSealer({ keyring });
  const vault = createSqliteMcpOAuthVault({ db, workspaceId: 'fixture', keyring, sealer });
  const insert = db.prepare('INSERT INTO mcp_oauth_vault VALUES (?, ?, 1)');
  for (const binding of [endpoint, otherEndpoint, userEndpoint]) {
    const plaintext = JSON.stringify({
      client: { clientId: 'fixture-client', authMethod: 'none' }, tokenEndpoint, resource: binding, tokens,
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
    })),
    resolveClientField: async () => undefined, confirmCall: () => async () => assert.fail('unexpected confirmation'),
  });
  t.after(() => oauth.close());
  const row = () => db.prepare('SELECT envelope, revision FROM mcp_oauth_vault WHERE binding = ?').get(endpoint);
  return { oauth, requests, row, bearer: () => oauth.bearerFor(source(endpoint))?.({ url: endpoint }) };
}

function metadata(url: string, discoveredEndpoint = tokenEndpoint) {
  assert.ok([resourceMetadata, issuerMetadata].includes(url), 'unexpected OAuth request');
  return url === resourceMetadata
    ? Response.json({ resource: endpoint, authorization_servers: [issuer] })
    : Response.json({ issuer, token_endpoint: discoveredEndpoint });
}

test('discovers an exact legacy endpoint and migrates the login in place', async (t) => {
  const { oauth, requests, row, bearer } = await fixture(t, metadata);
  const original = row();
  assert.equal(await bearer(), tokens.accessToken);
  assert.equal(oauth.configured?.(source(endpoint)), true);
  assert.ok(Number(row()?.revision) > Number(original?.revision));
  assert.notEqual(row()?.envelope, original?.envelope);
  assert.equal(await bearer(), tokens.accessToken);
  assert.deepEqual(requests, [resourceMetadata, issuerMetadata]);
});

test('keeps a mismatched row and prompts sign-in for its server only', async (t) => {
  const { oauth, requests, row, bearer } = await fixture(t, (url) => metadata(url, tokenEndpoint + '/'));
  const original = row();
  assert.equal(await bearer(), undefined);
  assert.equal(oauth.configured?.(source(endpoint)), false);
  assert.equal(oauth.configured?.(source(otherEndpoint)), true);
  assert.ok(original && original.envelope === row()?.envelope, 'the original row must be retained');
  assert.equal(await bearer(), undefined);
  assert.deepEqual(requests, [resourceMetadata, issuerMetadata]);
});

test('uses the existing login when discovery is unavailable and retries on next use', async (t) => {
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

const added = (url: string) => ({ id: url, config: { transport: 'http' as const, url, label: 'Added' } });

test('an owner-added HTTPS server uses its own grant and sends nothing before sign-in', async (t) => {
  const { oauth } = await fixture(t, metadata);
  assert.equal(oauth.configured?.(added(userEndpoint)), true);
  assert.ok(oauth.bearerFor?.(added(userEndpoint)));
  assert.equal(oauth.configured?.(added(origin + '/unsigned')), false);
  assert.equal(oauth.bearerFor?.(added(origin + '/unsigned')), undefined);
});

test('an owner-added copy of a bundled endpoint or a plain HTTP address has no browser sign-in', async (t) => {
  const { oauth, requests } = await fixture(t, metadata);
  for (const url of [endpoint, endpoint + '/', 'http://127.0.0.1:9/mcp']) {
    assert.equal(oauth.configured?.(added(url)), false);
    await assert.rejects(Promise.resolve(oauth.authorize?.(added(url))), /needs an HTTPS address/u);
  }
  assert.deepEqual(requests, []);
});
