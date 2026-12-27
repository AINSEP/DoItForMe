import { CommandRefusal } from '@difm/commands';
import { describeFailure, reportSignInFailure, type ExtensionReporter } from '../core/tool-failure.ts';
import { rememberSecret } from '@difm/contracts';
import { randomBytes } from 'node:crypto';
import type { McpOAuthVault } from '@difm/mcp-oauth';
import { createOAuthSession } from './mcp-oauth-session.ts';
import { createOAuthUrlGuard, startLoopbackAuthorizationReceiver } from '@jini-ai/oauth';
import { createSystemClock } from '@jini-ai/platform/system';
import type { PluginOAuth } from '@difm/contracts';
import type { McpConnectionAdapter } from './external-mcp-adapter.ts';
import type { McpSource } from './external-mcp-store.ts';
import { bindOwnerServerEgress, type OAuthEgress } from './external-mcp-oauth-egress.ts';

export type OAuthDeclaration = PluginOAuth & { endpoint: string; pluginId: string };
type Ports = {
  vault: McpOAuthVault & { configured: (input: { binding: string }) => boolean }; fetch: typeof globalThis.fetch; openBrowser: (input: { url: string }) => Promise<void>;
  declarations: () => OAuthDeclaration[]; report?: ExtensionReporter;
  resolveClientField: (input: { pluginId: string; target: string }) => Promise<string | undefined>;
  confirmCall: (config: Pick<PluginOAuth, 'label' | 'confirmation'>) => NonNullable<ReturnType<McpConnectionAdapter['policy']>['confirmCall']>;
  /** DNS and transport for the guarded sign-in requests of owner-added servers. */
  egress?: OAuthEgress;
};

type SessionTarget = Pick<OAuthDeclaration, 'endpoint' | 'pluginId'> & {
  origins: OAuthDeclaration['origins'] | 'any-https'; registration?: OAuthDeclaration['registration']; label?: string;
};

const sameAddress = (left: string, right: string) => new URL(left).href.replace(/\/$/u, '') === new URL(right).href.replace(/\/$/u, '');

/**
 * A server the owner added has no plugin to name its sign-in origins. Discovery therefore accepts any
 * public HTTPS origin and the server's own host (see bindOwnerServerEgress); the grant stays bound to this server's URL.
 */
function userDeclaration({ url, declarations }: { url: string; declarations: OAuthDeclaration[] }): SessionTarget | undefined {
  // A bundled plugin owns the sign-in for its own endpoint, so an owner-added copy never shares or clears that grant.
  if (new URL(url).protocol !== 'https:' || declarations.some(({ endpoint }) => sameAddress(endpoint, url))) return;
  return { endpoint: url, pluginId: '', origins: 'any-https' };
}

/** A bundled plugin names its sign-in origins; an owner-added server is limited by what its hosts are. */
function sessionEgress({ endpoint, origins, fetch, egress }: Pick<SessionTarget, 'endpoint' | 'origins'> & Pick<Ports, 'fetch' | 'egress'>) {
  if (origins === 'any-https') return bindOwnerServerEgress({ endpoint, egress });
  return {
    allows: (url: URL) => origins.includes(url.origin),
    fetch: (url: string, options: RequestInit = {}) => fetch(url, { ...options, redirect: options.redirect === 'manual' ? 'manual' : 'error' }),
  };
}

function bindOAuthSessions({ vault, fetch, openBrowser, resolveClientField, egress }: Ports) {
  const sessions = new Map<string, { pluginId: string; oauth: ReturnType<typeof createOAuthSession> }>();
  const get = ({ endpoint, pluginId, origins, registration, label }: SessionTarget) => {
    const key = JSON.stringify([endpoint, pluginId, origins, registration]);
    const existing = sessions.get(key);
    if (existing) return existing.oauth;
    const requests = sessionEgress({ endpoint, origins, fetch, egress });
    const guard = createOAuthUrlGuard({ assertAllowed: ({ url }) => {
      if (!requests.allows(url)) throw new Error('Unexpected OAuth origin.');
    } });
    const oauth = createOAuthSession({
      identity: { clientDisplayName: 'Do It For Me', softwareId: 'ai.difm.desktop' }, resourceUrl: endpoint, guard,
      fetchFn: ({ url }, options) => requests.fetch(url instanceof Request ? url.url : String(url), options),
      clock: createSystemClock(), randomBytesFn: ({ byteLength }) => randomBytes(byteLength),
      listen: startLoopbackAuthorizationReceiver, vault, openBrowser,
      ...(registration && { registration: {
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

function authorizer(find: (source: McpSource) => { authorize: () => Promise<unknown> } | undefined, report: Ports['report']) {
  return async (source: McpSource) => {
    const session = find(source);
    if (!session && !source.pluginId) {
      throw new CommandRefusal('INPUT', 'Browser sign-in needs an HTTPS address that no bundled plugin owns. For a bundled service, sign in from Agent Plugins.');
    }
    try { await session?.authorize(); }
    catch (error) {
      if (error instanceof CommandRefusal) throw error;
      if (source.pluginId) reportSignInFailure(report, 'extensions.oauth.authorize.' + source.pluginId, error);
      throw describeFailure(error, source.pluginId ? 'Sign-in did not complete. Open the connect card to try again.'
        : 'Sign-in did not complete. The server may not offer browser sign-in; try again or attach an API key.');
    }
  };
}

export function bindMcpOAuth(ports: Ports): McpConnectionAdapter {
  const { declarations, confirmCall } = ports;
  const { get, sessions } = bindOAuthSessions(ports);
  const find = (source: McpSource) => {
    const { config, pluginId } = source;
    if (config.transport !== 'http') return;
    const declaration = pluginId
      ? declarations().find(({ endpoint, pluginId: owner }) => owner === pluginId && endpoint === config.url)
      : userDeclaration({ url: config.url, declarations: declarations() });
    return declaration && get(declaration);
  };
  const policyFor = ({ config }: McpSource) => {
    if (config.transport !== 'http') return;
    const origin = new URL(config.url).hostname.replace(/\.$/u, '');
    return declarations().find(({ endpoint }) => new URL(endpoint).hostname === origin);
  };
  const signedIn = (source: McpSource) => source.config.transport === 'http' && Boolean(find(source)) &&
    ports.vault.configured({ binding: source.config.url });
  return {
    authorize: authorizer(find, ports.report),
    // An owner-added server sends a token only once its owner has signed in to it.
    bearerFor: (source) => !source.pluginId && !signedIn(source) ? undefined
      : bearerSupplier({ source, oauth: find(source), report: ports.report }),
    configured: (source) => signedIn(source),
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
