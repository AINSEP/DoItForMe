import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { createSqliteMcpOAuthVault } from '@difm/mcp-oauth/sqlite';
import { AesGcmSecretSealer, FixedRootKeyKeyring } from '@jini-ai/platform/secrets';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';
import { createNodeGuardedHttpPorts } from '@jini-ai/platform/http/guarded';
import { bindMcpOAuth } from './external-mcp-oauth.ts';
import { bindOwnerServerEgress } from './external-mcp-oauth-egress.ts';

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

const addedUrl = origin + '/added';
const addedMetadata = origin + '/.well-known/oauth-protected-resource/added';

/** An owner-added server whose metadata names other hosts; records every request the guarded transport sends. */
function ownerServer(t: TestContext, { url = addedUrl, metadataUrl = addedMetadata, issuerUrl = issuer, token = tokenEndpoint,
  addresses = {} as Record<string, string> } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE mcp_oauth_vault (binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL) STRICT');
  const keyring = new FixedRootKeyKeyring({ hex: '12'.repeat(32), hkdfSalt: 'fixture' });
  const vault = createSqliteMcpOAuthVault({ db, workspaceId: 'fixture', keyring, sealer: new AesGcmSecretSealer({ keyring }) });
  const requests: string[] = [];
  const browser: string[] = [];
  const own = new URL(url).origin;
  const oauth = bindMcpOAuth({
    vault, openBrowser: async ({ url: opened }) => { browser.push(opened); throw new Error('fixture stops at the browser'); },
    fetch: async () => assert.fail('owner-added sign-in must use the guarded transport'),
    declarations: () => [], resolveClientField: async () => undefined, confirmCall: () => async () => assert.fail('unexpected confirmation'),
    egress: {
      ...createNodeGuardedHttpPorts({}),
      dns: { resolve: async ({ hostname }) => [addresses[hostname] ?? '93.184.216.34'] },
      transport: { requestPinned: async ({ request }) => {
        requests.push(request.url);
        const body = request.url === metadataUrl ? { resource: url, authorization_servers: [issuerUrl] }
          : request.url === issuerUrl + '/.well-known/oauth-authorization-server'
            ? { issuer: issuerUrl, authorization_endpoint: own === issuerUrl ? own + '/authorize' : issuer + '/authorize', token_endpoint: token, registration_endpoint: issuerUrl + '/register', code_challenge_methods_supported: ['S256'] }
            : request.url === issuerUrl + '/register' ? { client_id: 'fixture-client', redirect_uris: [] } : undefined;
        return { status: body ? 200 : 404, headers: { 'content-type': 'application/json' }, bodyText: JSON.stringify(body ?? {}) };
      } },
    },
  });
  t.after(() => oauth.close());
  return { authorize: () => Promise.resolve(oauth.authorize?.(added(url))), requests, browser };
}

for (const token of ['https://10.0.0.5/token', 'https://169.254.169.254/token', 'https://localhost/token', 'https://[::1]/token', 'https://vault.internal/token']) {
  test(`refuses sign-in when the metadata names the private token endpoint ${token}`, async (t) => {
    const { authorize, requests, browser } = ownerServer(t, { token });
    await assert.rejects(authorize(), /Sign-in did not complete/u);
    assert.equal(requests.includes(token), false);
    assert.equal(requests.includes(issuer + '/register'), false);
    assert.deepEqual(browser, []);
  });
}

test('sends nothing to a sign-in host that resolves to a private address', async (t) => {
  const { authorize, requests, browser } = ownerServer(t, { addresses: { 'auth.example.test': '10.0.0.5' } });
  await assert.rejects(authorize(), /Sign-in did not complete/u);
  assert.deepEqual(requests.filter((url) => url.startsWith(issuer)), []);
  assert.deepEqual(browser, []);
});

test('lets an owner-added internal server sign in on its own host', async (t) => {
  const own = 'https://10.0.0.9';
  const { authorize, browser } = ownerServer(t, {
    url: own + '/mcp', metadataUrl: own + '/.well-known/oauth-protected-resource/mcp', issuerUrl: own, token: own + '/token',
  });
  await assert.rejects(authorize(), /Sign-in did not complete/u);
  assert.equal(browser.length, 1);
});

test('a guarded token request still names its form body', async () => {
  const sent: string[] = [];
  const requests = bindOwnerServerEgress({ endpoint: addedUrl, egress: {
    ...createNodeGuardedHttpPorts({}), dns: { resolve: async () => ['93.184.216.34'] },
    transport: { requestPinned: async ({ request }) => {
      sent.push(request.headers['content-type'] ?? '', String(request.body));
      return { status: 200, headers: {}, bodyText: '{}' };
    } },
  } });
  await requests.fetch(tokenEndpoint, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code' }) });
  assert.deepEqual(sent, ['application/x-www-form-urlencoded;charset=UTF-8', 'grant_type=authorization_code']);
});
