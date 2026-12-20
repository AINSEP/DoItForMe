import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { createSqliteMcpOAuthVault } from '@difm/mcp-oauth/sqlite';
import { AesGcmSecretSealer, FixedRootKeyKeyring, formatAad } from '@jini-ai/platform/secrets';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';
import { bindBundledStdioOAuth } from './bundled-stdio-oauth.ts';

const issuer = 'https://accounts.google.com';
const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const metadata = issuer + '/.well-known/oauth-authorization-server';
const oidcMetadata = issuer + '/.well-known/openid-configuration';
const source = (id: string) => ({
  id, pluginId: 'gmail', config: { transport: 'stdio' as const, command: 'node', args: ['server.js'], label: 'Gmail' },
  managedStdio: { oauth: {
    issuer, authorizationEndpoint: issuer + '/o/oauth2/v2/auth', tokenEndpoint,
    scopes: ['read'], clientSecretLabel: 'Gmail OAuth client', authorizationParameters: {},
  }, externalRiskTools: [] },
});

async function fixture(t: TestContext, respond: (url: string, options?: RequestInit) => Response, expired = false) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE mcp_oauth_vault (binding TEXT PRIMARY KEY, envelope TEXT NOT NULL, revision INTEGER NOT NULL) STRICT');
  const keyring = new FixedRootKeyKeyring({ hex: '12'.repeat(32), hkdfSalt: 'fixture' });
  const sealer = new AesGcmSecretSealer({ keyring });
  const vault = createSqliteMcpOAuthVault({ db, workspaceId: 'fixture', keyring, sealer });
  const insert = db.prepare('INSERT INTO mcp_oauth_vault VALUES (?, ?, 1)');
  for (const id of ['gmail', 'other']) {
    const binding = 'stdio:' + id;
    const aad = buildVaultAad({
      workspaceId: 'fixture', kind: 'mcp-auth', ownerKey: 'desktop-mcp-oauth', principalId: null, id: binding, binding,
    });
    const sealed = await sealer.seal({ key: await keyring.activeKey({}), plaintext: JSON.stringify({
      client: { clientId: 'fixture-client', authMethod: 'none' }, tokenEndpoint,
      tokens: { accessToken: id + '-access', refreshToken: 'fixture-refresh', tokenType: 'Bearer',
        expiresAt: expired ? '2000-01-01T00:00:00Z' : null, scopes: ['read'] },
    }), aad });
    insert.run(binding, JSON.stringify(sealed));
  }
  const requests: string[] = [];
  const errors: unknown[] = [];
  const oauth = bindBundledStdioOAuth({
    vault, report: ({ error }) => { errors.push(error); },
    openBrowser: async () => assert.fail('unexpected browser sign-in'),
    secrets: { list: async () => assert.fail('cutover must use the sealed client'), resolve: async () => assert.fail('unexpected secret lookup') },
    fetch: async (input, options) => { requests.push(String(input)); return respond(String(input), options); },
  });
  t.after(() => oauth.close());
  const envelope = (id = 'gmail') => {
    const row = db.prepare('SELECT envelope FROM mcp_oauth_vault WHERE binding = ?').get('stdio:' + id);
    assert.equal(typeof row?.envelope, 'string');
    return String(row?.envelope);
  };
  const issuance = async () => {
    const aad = formatAad({ kind: 'desktop-mcp-oauth', version: '2',
      parts: [JSON.stringify(['fixture', 'stdio:gmail', 'stdio:gmail', 'mcp-oauth'])] });
    return JSON.parse(await sealer.open({ sealed: JSON.parse(envelope()) }, { aad })).issuance;
  };
  return { envelope, issuance, requests, errors, bearer: (id = 'gmail') => oauth.bearer(source(id)),
    configured: (id = 'gmail') => vault.configured({ binding: 'stdio:' + id }) };
}

test('migrates managed stdio in place from matching configured issuer metadata', async (t) => {
  const { envelope, issuance, requests, bearer, configured } = await fixture(t, (url) => {
    if (url === metadata) return new Response(null, { status: 404 });
    assert.equal(url, oidcMetadata);
    return Response.json({ issuer, token_endpoint: tokenEndpoint });
  });
  const before = envelope();
  assert.equal(await bearer(), 'gmail-access');
  assert.equal(await bearer(), 'gmail-access');
  assert.equal(configured(), true);
  assert.notEqual(envelope(), before);
  assert.equal((await issuance()).issuer, issuer);
  assert.equal((await issuance()).resource, null);
  assert.deepEqual(requests, [metadata, oidcMetadata]);
});

for (const [field, document] of [
  ['issuer', { issuer: issuer + '/', token_endpoint: tokenEndpoint }],
  ['token endpoint', { issuer, token_endpoint: tokenEndpoint + '/' }],
] as const) {
  test(`an exact ${field} mismatch blocks only that stdio server and retains its envelope`, async (t) => {
    let first = true;
    const { envelope, requests, errors, bearer, configured } = await fixture(t, (url) => {
      assert.equal(url, metadata);
      const response = Response.json(first ? document : { issuer, token_endpoint: tokenEndpoint });
      first = false;
      return response;
    });
    const before = envelope();
    assert.equal(await bearer(), undefined);
    assert.equal(configured(), false);
    assert.equal(envelope(), before);
    assert.match(String(errors[0]), /needs a new browser sign-in/u);
    assert.equal(await bearer(), undefined);
    assert.equal(await bearer('other'), 'other-access');
    assert.equal(configured('other'), true);
    assert.deepEqual(requests, [metadata, metadata]);
  });
}

test('refreshes an expired managed stdio grant after cutover without a resource', async (t) => {
  const { issuance, requests, bearer } = await fixture(t, (url, options) => {
    if (url === metadata) return Response.json({ issuer, token_endpoint: tokenEndpoint });
    assert.equal(url, tokenEndpoint);
    const form = new URLSearchParams(String(options?.body));
    assert.equal(form.get('refresh_token'), 'fixture-refresh');
    assert.equal(form.has('resource'), false);
    return Response.json({ access_token: 'rotated-access', token_type: 'Bearer', expires_in: 3600 });
  }, true);
  assert.equal(await bearer(), 'rotated-access');
  assert.equal(await bearer(), 'rotated-access');
  assert.equal((await issuance()).resource, null);
  assert.deepEqual(requests, [metadata, tokenEndpoint]);
});
