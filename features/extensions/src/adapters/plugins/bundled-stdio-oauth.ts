import { CommandRefusal } from '@difm/commands';
import { describeFailure, reportSignInFailure, type ExtensionReporter } from '../../core/tool-failure.ts';
import { randomBytes } from 'node:crypto';
import type { McpOAuthVault } from '@difm/mcp-oauth';
import { createOAuthSession } from '../mcp-oauth-session.ts';
import { createOAuthUrlGuard, startLoopbackAuthorizationReceiver, type OAuthClient } from '@jini-ai/oauth';
import { createSystemClock } from '@jini-ai/platform/system';
import { z } from 'zod';
import type { McpSource } from '../external-mcp-store.ts';
import type { VaultStatusUse } from '../ports.ts';

type Ports = { report?: ExtensionReporter;
  vault: McpOAuthVault; secrets: VaultStatusUse;
  fetch: typeof globalThis.fetch; openBrowser: (input: { url: string }) => Promise<void>;
  resolveClientField?: (input: { pluginId: string; target: string }) => Promise<string | undefined>;
};
type ManagedSource = McpSource & { managedStdio: NonNullable<McpSource['managedStdio']> };
const clientField = z.string().min(1).max(1024).regex(/^[\x21-\x7e]+$/);
const clientSetup = z.strictObject({ clientId: clientField, clientSecret: clientField.optional() });

async function resolveClient({ secrets, label }: Pick<Ports, 'secrets'> & { label: string }): Promise<OAuthClient> {
  const matches = (await secrets.list()).filter((secret) => secret.label === label);
  const [entry] = matches;
  if (!entry || matches.length !== 1) throw new Error('Missing or ambiguous OAuth client setup.');
  const value = await secrets.resolve({ id: entry.id });
  const client = clientSetup.parse(JSON.parse(value ?? 'null'));
  return { ...client, authMethod: client.clientSecret ? 'client_secret_post' : 'none' };
}

/** Sign-in cannot start without the person's own OAuth client. Say which entries to save instead of a generic incident. */
function missingClient(source: ManagedSource) {
  const label = source.managedStdio.oauth.clientSecretLabel;
  return new CommandRefusal('HUMAN_REQUIRED', `Save the ${label} ID and client secret in Add your API keys > Plugins first, then select Sign in with browser again.`);
}

async function resolveSourceClient({ ports, source }: { ports: Ports; source: ManagedSource }) {
  const { pluginId } = source;
  if (pluginId && ports.resolveClientField) {
    const [clientId, clientSecret] = await Promise.all(['oauth-client-id', 'oauth-client-secret'].map((target) =>
      ports.resolveClientField!({ pluginId, target })));
    if (clientId || clientSecret) {
      const client = clientSetup.required().safeParse({ clientId, clientSecret });
      if (!client.success) throw missingClient(source);
      return { ...client.data, authMethod: 'client_secret_post' as const };
    }
  }
  const label = source.managedStdio.oauth.clientSecretLabel;
  if ((await ports.secrets.list()).every((secret) => secret.label !== label)) throw missingClient(source);
  return resolveClient({ secrets: ports.secrets, label });
}

function createConnection({ source, client, vault, fetch, openBrowser }: Omit<Ports, 'secrets'> & {
  source: ManagedSource; client: () => Promise<OAuthClient>;
}) {
  const { issuer, authorizationEndpoint, tokenEndpoint, scopes, authorizationParameters } = source.managedStdio.oauth;
  const guard = createOAuthUrlGuard({ assertAllowed: ({ url }) => {
    const endpoint = `${url.origin}${url.pathname}`;
    if (endpoint !== authorizationEndpoint && endpoint !== tokenEndpoint) throw new Error('Unexpected OAuth endpoint.');
  } });
  const issuerDiscoveryGuard = issuer ? createOAuthUrlGuard({ assertAllowed: ({ url }) => {
    if (url.origin !== new URL(issuer).origin) throw new Error('Unexpected OAuth metadata origin.');
  } }) : undefined;
  return createOAuthSession({ binding: `stdio:${source.id}`, provider: { issuer, authorizationEndpoint, tokenEndpoint, scopes, authorizationParameters, client },
    guard, issuerDiscoveryGuard, fetchFn: ({ url }, options) =>
      fetch(url, { ...options, redirect: options?.redirect === 'manual' ? 'manual' : 'error' }), vault, openBrowser,
    clock: createSystemClock(), randomBytesFn: ({ byteLength }) => randomBytes(byteLength), listen: startLoopbackAuthorizationReceiver });
}

export function bindBundledStdioOAuth(ports: Ports) {
  const connections = new Map<string, { pluginId?: string; oauth: ReturnType<typeof createOAuthSession> }>();
  const get = (source: ManagedSource) => {
    let entry = connections.get(source.id);
    if (!entry) {
      const client = () => resolveSourceClient({ ports, source });
      entry = { pluginId: source.pluginId, oauth: createConnection({ ...ports, source, client }) };
      connections.set(source.id, entry);
    }
    return entry.oauth;
  };
  return {
    authorize: async (source: ManagedSource) => {
      try { await get(source).authorize(); }
      catch (error) {
        if (error instanceof CommandRefusal) throw error;
        reportSignInFailure(ports.report, 'extensions.stdio.authorize.' + source.pluginId, error);
        throw describeFailure(error, `Sign-in did not complete. Check the ${source.managedStdio.oauth.clientSecretLabel} entry in Secrets and try again.`);
      }
    },
    bearer: (source: ManagedSource) => get(source).bearer().catch((error: unknown) => { ports.report?.({ operation: 'extensions.stdio.refresh', error }); return undefined; }),
    forget: (source: ManagedSource) => { get(source).forget(); connections.delete(source.id); },
    cancel: ({ pluginId }: { pluginId: string }) => {
      for (const entry of connections.values()) if (entry.pluginId === pluginId) entry.oauth.cancel();
    },
    close: async () => { await Promise.all([...connections.values()].map(({ oauth }) => oauth.close())); },
  };
}

export function isManagedStdio(source: McpSource): source is ManagedSource {
  return Boolean(source.pluginId && source.managedStdio && source.config.transport === 'stdio');
}
