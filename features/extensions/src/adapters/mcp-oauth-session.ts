import { rememberSecret } from '@difm/contracts';
import { nowIso, type Clock } from '@jini-ai/core/primitives';
import {
  beginAuthorizationCode, completeAuthorizationCode, createPendingAuthorizationStore, discoverAuthorizationServer,
  isTokenDueForRefresh, refreshAccessToken, registerOAuthClientDynamically,
  type OAuthClient, type OAuthFetch, type OAuthProviderDescriptor, type OAuthRandomBytes, type OAuthTokenSet, type OAuthUrlGuard,
  type startLoopbackAuthorizationReceiver,
} from '@jini-ai/oauth';
import type { McpOAuthIssuance, McpOAuthVault } from '@difm/mcp-oauth';

type Provider = {
  issuer?: string; authorizationEndpoint: string; tokenEndpoint: string; scopes: readonly string[]; resource?: string;
  authorizationParameters?: Readonly<Record<string, string>>;
  client: (input: { redirectUri: string }) => Promise<OAuthClient | { client: OAuthClient; registration: McpOAuthIssuance['registration'] }>;
};
type Identity = { clientDisplayName: string; softwareId: string };
type Registration = Extract<SessionPorts, { resourceUrl: string }>;
type SessionPorts = ({
  identity: Identity; resourceUrl: string; registration?: Provider;
} | { binding: string; provider: Provider; issuerDiscoveryGuard?: OAuthUrlGuard }) & {
  guard: OAuthUrlGuard; fetchFn: OAuthFetch; clock: Clock; randomBytesFn: OAuthRandomBytes;
  listen: typeof startLoopbackAuthorizationReceiver; vault: McpOAuthVault;
  openBrowser: (input: { url: string }) => Promise<void>;
};
const appIdentity = { clientDisplayName: 'Do It For Me', softwareId: 'ai.difm.desktop' };
const callbackTimeoutMs = 180_000;

/** Every token a session gets or hands out is hidden from logs and chat, whichever transport uses it. */
function remembered<T extends Pick<OAuthTokenSet, 'accessToken' | 'refreshToken'>>(tokens: T): T {
  rememberSecret(tokens.accessToken);
  rememberSecret(tokens.refreshToken ?? undefined);
  return tokens;
}

function abortableFetch({ fetchFn, signal }: { fetchFn: OAuthFetch; signal: AbortSignal }): OAuthFetch {
  return (request, options) => fetchFn(request, {
    ...options, signal: options?.signal ? AbortSignal.any([options.signal, signal]) : signal,
  });
}

async function discoverProvider({ ports, fetchFn }: { ports: Registration; fetchFn: OAuthFetch }): Promise<Provider> {
  const { identity, guard, resourceUrl } = ports;
  const { server, resource, resourceScopes } = await discoverAuthorizationServer({ fetchFn, guard, resourceUrl });
  const { issuer, authorizationEndpoint, tokenEndpoint, registrationEndpoint, tokenEndpointAuthMethodsSupported } = server;
  if (!authorizationEndpoint) throw new Error('The server does not offer browser sign-in.');
  return { issuer, authorizationEndpoint, tokenEndpoint, resource: resource ?? resourceUrl, scopes: resourceScopes,
    client: async ({ redirectUri }) => {
      if (!registrationEndpoint) throw new Error('The server does not offer client registration.');
      const registered = await registerOAuthClientDynamically({
        fetchFn, guard, registrationEndpoint, options: { ...identity, redirectUris: [redirectUri] }, scopes: resourceScopes,
      }, { tokenEndpointAuthMethod: 'none', authMethodsSupported: tokenEndpointAuthMethodsSupported,
        grantTypes: ['authorization_code', 'refresh_token'], responseTypes: ['code'] });
      return {
        client: { clientId: registered.clientId, clientSecret: registered.clientSecret ?? undefined, authMethod: registered.tokenEndpointAuthMethod },
        registration: { kind: 'dynamic', endpoint: registrationEndpoint, registered },
      };
    } };
}

async function authorize({ ports, binding, signal }: { ports: SessionPorts; binding: string; signal: AbortSignal }) {
  const fetchFn = abortableFetch({ fetchFn: ports.fetchFn, signal });
  const { clock, randomBytesFn } = ports;
  const config = 'provider' in ports ? ports.provider : ports.registration ?? await discoverProvider({ ports, fetchFn });
  const { issuer, authorizationEndpoint, tokenEndpoint, scopes, resource, authorizationParameters } = config;
  ports.guard.assertSafeUrl({ raw: authorizationEndpoint, label: 'authorization endpoint' });
  ports.guard.assertSafeUrl({ raw: tokenEndpoint, label: 'token endpoint' });
  const receiver = await ports.listen({}, { signal, timeoutMs: callbackTimeoutMs });
  const { redirectUri } = receiver;
  const registrationResult = await config.client({ redirectUri });
  if (!issuer) throw new Error('This OAuth provider does not declare an issuer.');
  const { client, registration } = 'client' in registrationResult ? registrationResult : {
    client: registrationResult,
    registration: { kind: 'static' as const, revision: JSON.stringify([issuer, authorizationEndpoint, tokenEndpoint, scopes]) },
  };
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
  const tokens = remembered(await completeAuthorizationCode({
    provider, pending, fetchFn, guard: ports.guard, clock, ownerKey: binding, client, params: { code, state },
  }));
  return { issuance: { issuer, client, registration, tokenEndpoint, resource: resource ?? null, scopes }, tokens };
}

async function refreshLegacy({ ports, binding, signal }: { ports: SessionPorts; binding: string; signal: AbortSignal }) {
  const row = await ports.vault.read({ binding });
  signal.throwIfAborted();
  if (!row) return;
  const { credentials, revision } = row;
  const { client, tokenEndpoint, resource } = credentials;
  const tokens = remembered(credentials.tokens);
  if (!isTokenDueForRefresh({ tokens, nowIso: nowIso({ clock: ports.clock }), skewMs: 30_000 })) return tokens.accessToken;
  if (!tokens.refreshToken) return;
  const next = remembered(await refreshAccessToken({
    fetchFn: abortableFetch({ fetchFn: ports.fetchFn, signal }), guard: ports.guard, clock: ports.clock,
    tokenEndpoint, client, refreshToken: tokens.refreshToken,
  }, { resource }));
  await ports.vault.save({ binding, credentials: { ...credentials, tokens: next }, expectedRevision: revision, signal });
  return next.accessToken;
}

function legacyDiscovery(ports: SessionPorts, fetchFn: OAuthFetch): Parameters<McpOAuthVault['useGrant']>[0]['discovery'] {
  if ('resourceUrl' in ports) {
    return { guard: ports.guard, fetchFn,
      ...(ports.registration && { discoveryUrl: ports.resourceUrl, legacyClientKind: 'static' }),
    };
  }
  const { issuerDiscoveryGuard, provider } = ports;
  if (issuerDiscoveryGuard && provider.issuer && provider.resource === undefined) {
    return { guard: issuerDiscoveryGuard, fetchFn, configuredIssuer: provider.issuer, legacyClientKind: 'static' };
  }
}

async function refresh({ ports, binding, signal }: { ports: SessionPorts; binding: string; signal: AbortSignal }) {
  const fetchFn = abortableFetch({ fetchFn: ports.fetchFn, signal });
  const result = await ports.vault.useGrant({
    binding, signal, discovery: legacyDiscovery(ports, fetchFn),
    isDue: (tokens) => isTokenDueForRefresh({ tokens, nowIso: nowIso({ clock: ports.clock }), skewMs: 30_000 }),
    checkEgress: async ({ tokenEndpoint }) => { ports.guard.assertSafeUrl({ raw: tokenEndpoint, label: 'token endpoint' }); },
    redeem: async ({ issuance, refreshToken }) => remembered(await refreshAccessToken({
      fetchFn, guard: ports.guard, clock: ports.clock,
      tokenEndpoint: issuance.tokenEndpoint, client: issuance.client, refreshToken,
    }, { resource: issuance.resource ?? undefined })),
  });
  if (result.kind === 'legacy') return refreshLegacy({ ports, binding, signal });
  if (result.kind === 'verified') return remembered(result.tokens).accessToken;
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
        const expectedRevision = ports.vault.grantRevision({ binding });
        const grant = await authorize({ ports, binding, signal: current.signal });
        await ports.vault.installGrant({ ...grant, binding, expectedRevision, signal: current.signal });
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
