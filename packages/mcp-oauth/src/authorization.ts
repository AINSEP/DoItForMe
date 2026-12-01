import {
  buildOAuthAuthorizationUrl, createPkcePair, discoverAuthorizationServer, exchangeOAuthAuthorizationCode,
  generateOAuthState, registerOAuthClientDynamically, type DiscoveredOAuthConfiguration, type OAuthFetch,
} from '@jini-ai/oauth';
import type { McpOAuthCredentials, McpOAuthPorts } from './ports.js';

export function abortableFetch({ fetchFn, signal }: { fetchFn: OAuthFetch; signal: AbortSignal }): OAuthFetch {
  return (request, options) => fetchFn(request, {
    ...options, signal: options?.signal ? AbortSignal.any([options.signal, signal]) : signal,
  });
}

async function register({ ports, redirectUri, discovery }: {
  ports: McpOAuthPorts; redirectUri: string; discovery: DiscoveredOAuthConfiguration;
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

async function discoverRegistration(ports: McpOAuthPorts) {
  const { fetchFn, guard, resourceUrl, registration } = ports;
  if (registration) {
    const { authorizationEndpoint, tokenEndpoint, scopes } = registration;
    guard.assertSafeUrl({ raw: authorizationEndpoint, label: 'authorization_endpoint' });
    guard.assertSafeUrl({ raw: tokenEndpoint, label: 'token_endpoint' });
    const client = await registration.client();
    return { authorizationEndpoint, tokenEndpoint, scopes, client: async () => client, resource: undefined };
  }
  const discovery = await discoverAuthorizationServer({ fetchFn, guard, resourceUrl });
  const { authorizationEndpoint, tokenEndpoint } = discovery.server;
  if (!authorizationEndpoint) throw new Error('The server does not offer browser sign-in.');
  return { authorizationEndpoint, tokenEndpoint, scopes: discovery.resourceScopes, resource: discovery.resource ?? resourceUrl,
    client: (redirectUri: string) => register({ ports, redirectUri, discovery }) };
}

export async function authorizeMcp({ ports, signal }: {
  ports: McpOAuthPorts; signal: AbortSignal;
}): Promise<McpOAuthCredentials> {
  const fetchFn = abortableFetch({ fetchFn: ports.fetchFn, signal });
  const { guard, randomBytesFn, clock } = ports;
  const { authorizationEndpoint, tokenEndpoint, scopes, client: getClient, resource } = await discoverRegistration({ ...ports, fetchFn });
  const receiver = await ports.listen({}, { signal, timeoutMs: 180_000 });
  const { redirectUri } = receiver;
  const client = await getClient(redirectUri);
  const { codeVerifier, codeChallenge } = createPkcePair({ randomBytesFn });
  const state = generateOAuthState({ randomBytesFn });
  const url = buildOAuthAuthorizationUrl({ authorizationEndpoint, clientId: client.clientId, redirectUri, state, codeChallenge },
    { scope: scopes.join(' '), resource });
  const callback = receiver.receive({ expectedState: state });
  void callback.catch(() => undefined);
  signal.throwIfAborted();
  await ports.openBrowser({ url });
  const { code } = await callback;
  const tokens = await exchangeOAuthAuthorizationCode({ fetchFn, guard, clock, tokenEndpoint, client, redirectUri, code,
    codeVerifier }, { resource });
  return { client, tokenEndpoint, resource, tokens };
}
