import { CommandRefusal } from '@difm/commands';
import { describeFailure, type ExtensionReporter } from './failures.ts';
import { rememberSecret } from '@difm/contracts';
import { randomBytes } from 'node:crypto';
import type { McpOAuthVault } from '@difm/mcp-oauth';
import { createOAuthSession } from './mcp-oauth-session.ts';
import { createOAuthUrlGuard, startLoopbackAuthorizationReceiver } from '@jini-ai/oauth';
import { createSystemClock } from '@jini-ai/platform/system';
import type { PluginOAuth } from '@difm/contracts';
import type { McpConnectionAdapter } from './external-mcp-adapter.ts';
import type { McpSource } from './external-mcp-store.ts';

export type OAuthDeclaration = PluginOAuth & { endpoint: string; pluginId: string };
type Ports = {
  vault: McpOAuthVault & { configured: (input: { binding: string }) => boolean }; fetch: typeof globalThis.fetch; openBrowser: (input: { url: string }) => Promise<void>;
  declarations: () => OAuthDeclaration[]; report?: ExtensionReporter;
  resolveClientField: (input: { pluginId: string; target: string }) => Promise<string | undefined>;
  confirmCall: (config: Pick<PluginOAuth, 'label' | 'confirmation'>) => NonNullable<ReturnType<McpConnectionAdapter['policy']>['confirmCall']>;
};

function bindOAuthSessions({ vault, fetch, openBrowser, resolveClientField }: Ports) {
  const sessions = new Map<string, { pluginId: string; oauth: ReturnType<typeof createOAuthSession> }>();
  const get = ({ endpoint, pluginId, origins, registration, label }: OAuthDeclaration) => {
    const key = JSON.stringify([endpoint, pluginId, origins, registration]);
    const existing = sessions.get(key);
    if (existing) return existing.oauth;
    const guard = createOAuthUrlGuard({ assertAllowed: ({ url }) => {
      if (!origins.includes(url.origin)) throw new Error('Unexpected OAuth origin.');
    } });
    const oauth = createOAuthSession({
      identity: { clientDisplayName: 'Do It For Me', softwareId: 'ai.difm.desktop' }, resourceUrl: endpoint, guard,
      fetchFn: ({ url }, options) => fetch(url, { ...options, redirect: options?.redirect === 'manual' ? 'manual' : 'error' }),
      clock: createSystemClock(), randomBytesFn: ({ byteLength }) => randomBytes(byteLength),
      listen: startLoopbackAuthorizationReceiver, vault, openBrowser,
      ...(registration && { discoveryUrl: endpoint, registration: {
        issuer: registration.issuer, authorizationEndpoint: registration.authorizationEndpoint, tokenEndpoint: registration.tokenEndpoint, scopes: registration.scopes,
        client: async () => {
          const { clientIdTarget, clientSecretTarget, authMethod } = registration;
          const clientId = (await resolveClientField({ pluginId, target: clientIdTarget }))?.trim();
          const clientSecret = clientSecretTarget && (await resolveClientField({ pluginId, target: clientSecretTarget }))?.trim();
          if (!clientId || (clientSecretTarget && !clientSecret)) {
            throw new CommandRefusal('HUMAN_REQUIRED', `Save the ${label} client ID${clientSecretTarget ? ' and client secret' : ''} in Add your API keys > Plugins first, then select Sign in with browser again.`);
          }
          return { clientId, clientSecret, authMethod };
        },
      } }),
    });
    sessions.set(key, { pluginId, oauth });
    return oauth;
  };
  return { get, sessions };
}

type BearerFor = NonNullable<McpConnectionAdapter['bearerFor']>;

/** A token supplier for this server's own URL only; a failed refresh is reported and sends no token. */
function bearerSupplier({ source, oauth, report }: {
  source: McpSource; oauth?: { bearer: () => Promise<string | undefined> }; report?: Ports['report'];
}): ReturnType<BearerFor> {
  if (source.config.transport !== 'http' || !oauth) return undefined;
  return async ({ url }, { signal } = {}) => {
    if (source.config.transport !== 'http' || url !== source.config.url || signal?.aborted) return;
    const token = await oauth.bearer().catch((error: unknown) => { report?.({ operation: 'extensions.oauth.refresh', error }); return undefined; });
    rememberSecret(token);
    return signal?.aborted ? undefined : token;
  };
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
      catch (error) {
        if (error instanceof CommandRefusal) throw error;
        throw describeFailure(error, 'Sign-in did not complete. Open the connect card to try again.');
      }
    },
    bearerFor: (source) => bearerSupplier({ source, oauth: find(source), report: ports.report }),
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
      confirmCall: confirmCall(policy) } : { confirmCall: confirmCall({
        label: source.config.label, confirmation: 'Review the exact arguments for this protected tool call.',
      }) };
    },
    close: async () => { await Promise.all([...sessions.values()].map(({ oauth }) => oauth.close())); },
  };
}
