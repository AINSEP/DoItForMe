import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CommandRefusal } from '@difm/commands';
import { bindBundledStdioOAuth } from './bundled-stdio-oauth.ts';

const source = {
  id: 'gmail-src', pluginId: 'gmail', config: { transport: 'stdio' as const, command: 'node', args: ['server.js'] },
  managedStdio: { oauth: {
    issuer: 'https://accounts.example.test', authorizationEndpoint: 'https://accounts.example.test/o/oauth2/v2/auth', tokenEndpoint: 'https://oauth2.example.test/token',
    scopes: ['https://www.googleapis.com/auth/gmail.readonly'], clientSecretLabel: 'Gmail OAuth client',
  } },
};

function ports(fields: Record<string, string | undefined>, opened: string[]) {
  return {
    vault: { grantRevision: () => 0, read: async () => undefined, save: async () => {}, clear: () => {} },
    secrets: { list: async () => [], resolve: async () => undefined },
    fetch: (async () => { throw new Error('no network in tests'); }) as unknown as typeof fetch,
    openBrowser: async ({ url }: { url: string }) => { opened.push(url); },
    resolveClientField: async ({ target }: { target: string }) => fields[target],
  } as unknown as Parameters<typeof bindBundledStdioOAuth>[0];
}

test('Sign in with browser explains the missing OAuth client instead of a generic incident', async () => {
  const opened: string[] = [];
  const oauth = bindBundledStdioOAuth(ports({}, opened));
  await assert.rejects(oauth.authorize(source as never), (error: unknown) => {
    assert.ok(error instanceof CommandRefusal);
    assert.equal(error.code, 'HUMAN_REQUIRED');
    assert.match(error.message, /Save the Gmail OAuth client ID and client secret in Add your API keys > Plugins/);
    return true;
  });
  assert.deepEqual(opened, []);
  await oauth.close();
});

test('a client ID without its secret is refused with the same guidance', async () => {
  const opened: string[] = [];
  const oauth = bindBundledStdioOAuth(ports({ 'oauth-client-id': 'id-123.apps.example.test' }, opened));
  await assert.rejects(oauth.authorize(source as never), (error: unknown) => error instanceof CommandRefusal && error.code === 'HUMAN_REQUIRED');
  assert.deepEqual(opened, []);
  await oauth.close();
});

test('with a saved client, Sign in with browser opens the provider sign-in page in the system browser', async () => {
  const opened: string[] = [];
  const oauth = bindBundledStdioOAuth(ports({ 'oauth-client-id': 'id-123.apps.example.test', 'oauth-client-secret': 'secret-xyz' }, opened));
  const signIn = oauth.authorize(source as never).catch((error: unknown) => error);
  for (let i = 0; i < 100 && !opened.length; i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
  oauth.cancel({ pluginId: 'gmail' });
  await signIn;
  await oauth.close();
  assert.equal(opened.length, 1);
  const url = new URL(opened[0]!);
  assert.equal(`${url.origin}${url.pathname}`, source.managedStdio.oauth.authorizationEndpoint);
  assert.equal(url.searchParams.get('client_id'), 'id-123.apps.example.test');
  assert.match(url.searchParams.get('redirect_uri') ?? '', /^http:\/\/127\.0\.0\.1:\d+\//);
});

test('completed sign-in installs issuer, client, token endpoint and resource through the V2 port', async () => {
  const { createOAuthSession } = await import('../mcp-oauth-session.ts');
  const { createOAuthUrlGuard } = await import('@jini-ai/oauth');
  const { createSystemClock } = await import('@jini-ai/platform/system');
  const { randomBytes } = await import('node:crypto');
  const issuer = 'https://accounts.example.test';
  const tokenEndpoint = 'https://oauth2.example.test/token';
  const resource = 'https://mcp.example.test';
  const client = { clientId: 'fixture', authMethod: 'none' as const };
  const { vault } = ports({}, []);
  let installed = false;
  let browser: ((url: string) => void) | undefined;
  const browserOpened = new Promise<string>((resolve) => { browser = resolve; });
  const session = createOAuthSession({
    binding: resource, provider: { issuer, authorizationEndpoint: issuer + '/authorize', tokenEndpoint, resource, scopes: ['read'],
      client: async () => client },
    vault: { ...vault, installGrant: async ({ issuance }) => {
      assert.equal(issuance.issuer, issuer);
      assert.equal(issuance.tokenEndpoint, tokenEndpoint);
      assert.equal(issuance.resource, resource);
      assert.ok(issuance.client.clientId === client.clientId && issuance.client.authMethod === client.authMethod);
      installed = true;
    } },
    guard: createOAuthUrlGuard({ assertAllowed: () => {} }),
    fetchFn: async () => Response.json({ access_token: 'synthetic', token_type: 'Bearer', expires_in: 300 }),
    clock: createSystemClock(), randomBytesFn: ({ byteLength }) => randomBytes(byteLength),
    listen: async () => ({
      redirectUri: 'http://127.0.0.1:31313/callback',
      receive: async ({ expectedState }) => {
        await browserOpened;
        return { state: expectedState, code: 'synthetic-code' };
      },
      close: async () => {},
    }),
    openBrowser: async ({ url }) => { browser?.(url); },
  });
  await session.authorize();
  assert.ok(installed, 'the completed sign-in did not use the V2 installer');
  await session.close();
});

test('a failed credential read records the plugin and the redacted reason', async (t) => {
  const warning = t.mock.method(console, 'warn', () => {});
  const incidents: { operation: string; error: unknown }[] = [];
  const oauth = bindBundledStdioOAuth({ ...ports({}, []), report: (incident) => incidents.push(incident),
    resolveClientField: async () => { throw new Error('Credential read failed, password=made-up-value'); } });
  t.after(() => oauth.close());
  await assert.rejects(oauth.authorize(source as never), /Sign-in did not complete/u);
  assert.equal(incidents[0]?.operation, 'extensions.stdio.authorize.gmail');
  const error = incidents[0]?.error;
  assert.ok(error instanceof Error);
  assert.match(error.message, /Credential read failed/u);
  assert.doesNotMatch(error.message, /made-up-value/u);
  assert.doesNotMatch(String(warning.mock.calls[0]?.arguments.at(-1)), /made-up-value/u);
});
