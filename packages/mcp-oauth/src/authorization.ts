import {
  buildOAuthAuthorizationUrl, createPkcePair, discoverAuthorizationServer, exchangeOAuthAuthorizationCode,
  generateOAuthState, registerOAuthClientDynamically, type DiscoveredOAuthConfiguration, type OAuthClient, type OAuthFetch,
} from '@jini-ai/oauth';
import type { McpOAuthCredentials, McpOAuthPorts } from './ports.js';

export function abortableFetch({ fetchFn, signal }: { fetchFn: OAuthFetch; signal: AbortSignal }): OAuthFetch {
  return (request, options) => fetchFn(request, {
    ...options, signal: options?.signal ? AbortSignal.any([options.signal, signal]) : signal,
  });
}

async function register({ ports, redirectUri, discovery }: {
  ports: Extract<McpOAuthPorts, { resourceUrl: string }>; redirectUri: string; discovery: DiscoveredOAuthConfiguration;
}) {
  const { registrationEndpoint, tokenEndpointAuthMethodsSupported } = discovery.server;
  if (!registrationEndpoint) throw new Error('The server does not offer client registration.');
  const registration = await registerOAuthClientDynamically({
    fetchFn: ports.fetchFn, guard: ports.guard, registrationEndpoint,
    options: { ...ports.identity, redirectUris: [redirectUri] },
    scopes: discovery.resourceScopes,
  }, {
    tokenEndpointAuthMethod: 'none', authMethodsSupported: tokenEndpointAuthMethodsSupported,
    grantTypes: ['authorization_code', 'refresh_token'], responseTypes: ['code'],
  });
  return { clientId: registration.clientId, clientSecret: registration.clientSecret ?? undefined,
    authMethod: registration.tokenEndpointAuthMethod };
}

type AuthorizationProvider = {
  authorizationEndpoint: string; tokenEndpoint: string; scopes: readonly string[]; resource?: string;
  authorizationParameters?: Readonly<Record<string, string>>;
  client: (input: { redirectUri: string }) => Promise<OAuthClient>;
};

async function authorizationProvider({ ports, fetchFn }: { ports: McpOAuthPorts; fetchFn: OAuthFetch }): Promise<AuthorizationProvider> {
  if ('provider' in ports) return ports.provider;
  const { guard, resourceUrl, registration } = ports;
  if (registration) return registration;
  const discovery = await discoverAuthorizationServer({ fetchFn, guard, resourceUrl });
  const { authorizationEndpoint, tokenEndpoint } = discovery.server;
  if (!authorizationEndpoint) throw new Error('The server does not offer browser sign-in.');
  return { authorizationEndpoint, tokenEndpoint, resource: discovery.resource ?? resourceUrl, scopes: discovery.resourceScopes,
    client: ({ redirectUri }) => register({ ports: { ...ports, fetchFn }, redirectUri, discovery }) };
}

export async function authorizeMcp({ ports, signal }: {
  ports: McpOAuthPorts; signal: AbortSignal;
}): Promise<McpOAuthCredentials> {
  const fetchFn = abortableFetch({ fetchFn: ports.fetchFn, signal });
  const { guard, randomBytesFn, clock } = ports;
  const { authorizationEndpoint, tokenEndpoint, scopes, resource, authorizationParameters, client: resolveClient } =
    await authorizationProvider({ ports, fetchFn });
  guard.assertSafeUrl({ raw: authorizationEndpoint, label: 'authorization endpoint' });
  guard.assertSafeUrl({ raw: tokenEndpoint, label: 'token endpoint' });
  const receiver = await ports.listen({}, { signal, timeoutMs: 180_000 });
  const { redirectUri } = receiver;
  const client = await resolveClient({ redirectUri });
  const { codeVerifier, codeChallenge } = createPkcePair({ randomBytesFn });
  const state = generateOAuthState({ randomBytesFn });
  const url = new URL(buildOAuthAuthorizationUrl({ authorizationEndpoint, clientId: client.clientId, redirectUri, state, codeChallenge },
    { scope: scopes.join(' '), resource }));
  for (const [name, value] of Object.entries(authorizationParameters ?? {})) {
    if (!url.searchParams.has(name) && name !== 'resource') url.searchParams.set(name, value);
  }
  const callback = receiver.receive({ expectedState: state });
  void callback.catch(() => undefined);
  signal.throwIfAborted();
  await ports.openBrowser({ url: url.href });
  const { code } = await callback;
  const tokens = await exchangeOAuthAuthorizationCode({ fetchFn, guard, clock, tokenEndpoint, client, redirectUri, code,
    codeVerifier }, { resource });
  return { client, tokenEndpoint, resource, tokens };
}
