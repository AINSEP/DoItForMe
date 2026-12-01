import { nowIso } from '@jini-ai/core/primitives';
import { isTokenDueForRefresh, refreshAccessToken } from '@jini-ai/oauth';
import { abortableFetch, authorizeMcp } from './authorization.js';
import type { McpOAuthPorts } from './ports.js';

export type { McpOAuthCredentials, McpOAuthPorts, McpOAuthVault } from './ports.js';

async function refresh({ ports, signal }: { ports: McpOAuthPorts; signal: AbortSignal }) {
  const binding = 'binding' in ports ? ports.binding : ports.resourceUrl;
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

export function createMcpOAuth(ports: McpOAuthPorts) {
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
        const credentials = await authorizeMcp({ ports, signal: current.signal });
        await ports.vault.save({ binding, credentials, expectedRevision: existing?.revision ?? null, signal: current.signal });
      })().finally(() => { current.abort(); signIn = undefined; });
      return signIn;
    },
    bearer: async () => {
      if (signIn || closed) return;
      if (!refreshing) refreshing = refresh({ ports, signal: attempt.signal }).finally(() => { refreshing = undefined; });
      return refreshing;
    },
    forget: () => { cancel(); ports.vault.clear({ binding }); },
    cancel,
    close: async () => { closed = true; cancel(); await Promise.allSettled([signIn, refreshing]); },
  };
}
