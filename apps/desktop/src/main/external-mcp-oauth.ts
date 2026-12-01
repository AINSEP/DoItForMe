import { randomBytes } from 'node:crypto';
import { createMcpOAuth, type McpOAuthVault } from '@difm/mcp-oauth';
import { createOAuthUrlGuard, startLoopbackAuthorizationReceiver } from '@jini-ai/oauth';
import { createSystemClock } from '@jini-ai/platform/system';
import type { PluginOAuth } from '../contracts/plugin-contributions.ts';
import type { McpConnectionAdapter } from './external-mcp-adapter.ts';
import type { McpSource } from './external-mcp-store.ts';

export type OAuthDeclaration = PluginOAuth & { endpoint: string; pluginId: string };
type Ports = {
  vault: McpOAuthVault & { configured: (input: { binding: string }) => boolean }; fetch: typeof globalThis.fetch; openBrowser: (input: { url: string }) => Promise<void>;
  declarations: () => OAuthDeclaration[];
  confirmCall: (config: PluginOAuth) => NonNullable<ReturnType<McpConnectionAdapter['policy']>['confirmCall']>;
};

function bindOAuthSessions({ vault, fetch, openBrowser }: Ports) {
  const sessions = new Map<string, { pluginId: string; oauth: ReturnType<typeof createMcpOAuth> }>();
  const get = ({ endpoint, pluginId, origins }: OAuthDeclaration) => {
    const key = JSON.stringify([endpoint, pluginId, origins]);
    const existing = sessions.get(key);
    if (existing) return existing.oauth;
    const guard = createOAuthUrlGuard({ assertAllowed: ({ url }) => {
      if (!origins.includes(url.origin)) throw new Error('Unexpected OAuth origin.');
    } });
    const oauth = createMcpOAuth({
      identity: { clientDisplayName: 'Do It For Me', softwareId: 'ai.difm.desktop' }, resourceUrl: endpoint, guard,
      fetchFn: ({ url }, options) => fetch(url, { ...options, redirect: 'error' }),
      clock: createSystemClock(), randomBytesFn: ({ byteLength }) => randomBytes(byteLength),
      listen: startLoopbackAuthorizationReceiver, vault, openBrowser,
    });
    sessions.set(key, { pluginId, oauth });
    return oauth;
  };
  return { get, sessions };
}

export function bindMcpOAuth(ports: Ports): McpConnectionAdapter {
  const { declarations, confirmCall } = ports;
  const { get, sessions } = bindOAuthSessions(ports);
  const find = (source: McpSource) => {
    const { config, pluginId } = source;
    if (config.transport !== 'http' || !pluginId) return;
    const declaration = declarations().find(({ endpoint, pluginId: owner }) => owner === pluginId && endpoint === config.url);
    return declaration && get(declaration);
  };
  const policyFor = ({ config }: McpSource) => {
    if (config.transport !== 'http') return;
    const origin = new URL(config.url).hostname.replace(/\.$/u, '');
    return declarations().find(({ endpoint }) => new URL(endpoint).hostname === origin);
  };
  return {
    authorize: async (source) => {
      try { await find(source)?.authorize(); }
      catch { throw new Error('Sign-in did not complete. Open the connect card to try again.'); }
    },
    bearerFor: (source) => {
      const oauth = find(source);
      return source.config.transport === 'http' && oauth ? async ({ url }, { signal } = {}) => {
        if (source.config.transport !== 'http' || url !== source.config.url || signal?.aborted) return;
        const token = await oauth.bearer().catch(() => undefined);
        return signal?.aborted ? undefined : token;
      } : undefined;
    },
    configured: (source) => source.config.transport === 'http' && Boolean(find(source)) &&
      ports.vault.configured({ binding: source.config.url }),
    forget: (source) => { find(source)?.forget(); },
    cancel: ({ pluginId }) => {
      for (const session of sessions.values()) if (session.pluginId === pluginId) session.oauth.cancel();
    },
    requiresWrite: ({ source, tool }) => {
      const policy = policyFor(source);
      return Boolean(policy && !policy.readTools.includes(tool.name));
    },
    policy: (source) => {
      const policy = policyFor(source);
      return policy ? { hostConfirmation: ({ remoteName, declaredAnnotations }) =>
        policy.readTools.includes(remoteName) && declaredAnnotations?.readOnlyHint !== false ? 'none' : 'confirm',
      confirmCall: confirmCall(policy) } : {};
    },
    close: async () => { await Promise.all([...sessions.values()].map(({ oauth }) => oauth.close())); },
  };
}
