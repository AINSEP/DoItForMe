import { nowIso, type Clock } from '@jini-ai/core/primitives';
import {
  beginAuthorizationCode, completeAuthorizationCode, createPendingAuthorizationStore, discoverAuthorizationServer,
  isTokenDueForRefresh, refreshAccessToken, registerOAuthClientDynamically,
  type OAuthClient, type OAuthFetch, type OAuthProviderDescriptor, type OAuthRandomBytes, type OAuthUrlGuard,
  type startLoopbackAuthorizationReceiver,
} from '@jini-ai/oauth';
import type { McpOAuthVault } from '@difm/mcp-oauth';

type Provider = {
  authorizationEndpoint: string; tokenEndpoint: string; scopes: readonly string[]; resource?: string;
  authorizationParameters?: Readonly<Record<string, string>>;
  client: (input: { redirectUri: string }) => Promise<OAuthClient>;
};
type Identity = { clientDisplayName: string; softwareId: string };
type Registration = Extract<SessionPorts, { resourceUrl: string }>;
type SessionPorts = ({
  identity: Identity; resourceUrl: string; registration?: Provider;
} | { binding: string; provider: Provider }) & {
  guard: OAuthUrlGuard; fetchFn: OAuthFetch; clock: Clock; randomBytesFn: OAuthRandomBytes;
  listen: typeof startLoopbackAuthorizationReceiver; vault: McpOAuthVault;
  openBrowser: (input: { url: string }) => Promise<void>;
};
const appIdentity = { clientDisplayName: 'Do It For Me', softwareId: 'ai.difm.desktop' };
const callbackTimeoutMs = 180_000;

function abortableFetch({ fetchFn, signal }: { fetchFn: OAuthFetch; signal: AbortSignal }): OAuthFetch {
  return (request, options) => fetchFn(request, {
    ...options, signal: options?.signal ? AbortSignal.any([options.signal, signal]) : signal,
  });
}

async function discoverProvider({ ports, fetchFn }: { ports: Registration; fetchFn: OAuthFetch }): Promise<Provider> {
  const { identity, guard, resourceUrl } = ports;
  const { server, resource, resourceScopes } = await discoverAuthorizationServer({ fetchFn, guard, resourceUrl });
  const { authorizationEndpoint, tokenEndpoint, registrationEndpoint, tokenEndpointAuthMethodsSupported } = server;
  if (!authorizationEndpoint) throw new Error('The server does not offer browser sign-in.');
  return { authorizationEndpoint, tokenEndpoint, resource: resource ?? resourceUrl, scopes: resourceScopes,
    client: async ({ redirectUri }) => {
      if (!registrationEndpoint) throw new Error('The server does not offer client registration.');
      const client = await registerOAuthClientDynamically({
        fetchFn, guard, registrationEndpoint, options: { ...identity, redirectUris: [redirectUri] }, scopes: resourceScopes,
      }, { tokenEndpointAuthMethod: 'none', authMethodsSupported: tokenEndpointAuthMethodsSupported,
        grantTypes: ['authorization_code', 'refresh_token'], responseTypes: ['code'] });
      return { clientId: client.clientId, clientSecret: client.clientSecret ?? undefined, authMethod: client.tokenEndpointAuthMethod };
    } };
}

async function authorize({ ports, binding, signal }: { ports: SessionPorts; binding: string; signal: AbortSignal }) {
  const fetchFn = abortableFetch({ fetchFn: ports.fetchFn, signal });
  const { clock, randomBytesFn } = ports;
  const config = 'provider' in ports ? ports.provider : ports.registration ?? await discoverProvider({ ports, fetchFn });
  const { authorizationEndpoint, tokenEndpoint, scopes, resource, authorizationParameters } = config;
  ports.guard.assertSafeUrl({ raw: authorizationEndpoint, label: 'authorization endpoint' });
  ports.guard.assertSafeUrl({ raw: tokenEndpoint, label: 'token endpoint' });
  const receiver = await ports.listen({}, { signal, timeoutMs: callbackTimeoutMs });
  const { redirectUri } = receiver;
  const client = await config.client({ redirectUri });
  const provider: OAuthProviderDescriptor = { providerId: 'desktop-mcp', label: 'MCP', supportedGrants: ['authorization_code'],
    authorizationEndpoint, tokenEndpoint, defaultScopes: scopes, usesPkce: true, clientAuth: client.authMethod };
  const pending = createPendingAuthorizationStore({ clock, randomBytesFn }, { ttlMs: callbackTimeoutMs });
  const guard: OAuthUrlGuard = { assertSafeUrl: (input) =>
    input.label === 'redirect URI' && input.raw === redirectUri ? new URL(redirectUri) : ports.guard.assertSafeUrl(input) };
  const options = { ...('identity' in ports ? ports.identity : appIdentity), redirectUris: [redirectUri] };
  const { authorizationUrl, state } = await beginAuthorizationCode({
    provider, pending, randomBytesFn, guard, options, ownerKey: binding, client, redirectUri,
  }, { resource, scopes, extraAuthorizationParams: authorizationParameters });
  signal.throwIfAborted();
  const [{ code }] = await Promise.all([receiver.receive({ expectedState: state }),
    Promise.resolve().then(() => ports.openBrowser({ url: authorizationUrl }))]);
  const tokens = await completeAuthorizationCode({
    provider, pending, fetchFn, guard: ports.guard, clock, ownerKey: binding, client, params: { code, state },
  });
  return { client, tokenEndpoint, resource, tokens };
}

async function refresh({ ports, binding, signal }: { ports: SessionPorts; binding: string; signal: AbortSignal }) {
  const row = await ports.vault.read({ binding });
  signal.throwIfAborted();
  if (!row) return;
  const { credentials, revision } = row;
  const { tokens, client, tokenEndpoint, resource } = credentials;
  if (!isTokenDueForRefresh({ tokens, nowIso: nowIso({ clock: ports.clock }), skewMs: 30_000 })) return tokens.accessToken;
  if (!tokens.refreshToken) return;
  const next = await refreshAccessToken({
    fetchFn: abortableFetch({ fetchFn: ports.fetchFn, signal }), guard: ports.guard, clock: ports.clock,
    tokenEndpoint, client, refreshToken: tokens.refreshToken,
  }, { resource });
  await ports.vault.save({ binding, credentials: { ...credentials, tokens: next }, expectedRevision: revision, signal });
  return next.accessToken;
}

export function createOAuthSession(ports: SessionPorts) {
  const binding = 'binding' in ports ? ports.binding : ports.resourceUrl;
  let closed = false;
  let signIn: Promise<void> | undefined;
  let refreshing: Promise<string | undefined> | undefined;
  let attempt = new AbortController();
  const cancel = () => {
    attempt.abort();
    attempt = new AbortController();
  };
  return {
    authorize: async () => {
      if (closed) throw new Error('The OAuth connection is closed.');
      if (signIn) return signIn;
      cancel();
      const current = attempt;
      signIn = (async () => {
        const existing = await ports.vault.read({ binding });
        const credentials = await authorize({ ports, binding, signal: current.signal });
        await ports.vault.save({ binding, credentials, expectedRevision: existing?.revision ?? null, signal: current.signal });
      })().finally(() => {
        current.abort();
        if (attempt === current) attempt = new AbortController();
        signIn = undefined;
      });
      return signIn;
    },
    bearer: async () => {
      if (signIn || closed) return;
      if (!refreshing) refreshing = refresh({ ports, binding, signal: attempt.signal }).finally(() => { refreshing = undefined; });
      return refreshing;
    },
    forget: () => { cancel(); ports.vault.clear({ binding }); },
    cancel,
    close: async () => { closed = true; cancel(); await Promise.allSettled([signIn, refreshing]); },
  };
}
