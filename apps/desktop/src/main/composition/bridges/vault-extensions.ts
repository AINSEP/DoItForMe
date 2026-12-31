import type { VaultDiagnostics, VaultMessagingConnection, VaultPluginStatus } from '@difm/contracts';
import { bindApiKeys, type DesktopSecrets, type FastApiKeys, type PluginSecretRefs, type SecretCards } from '@difm/secrets-vault/adapters';
import { bindCredentialRequests } from '@difm/secrets-vault/tools';
import type { InstalledPackage } from '../../../contracts/plugins.ts';
import { redactChatCredentials } from '../../../contracts/chat-credentials.ts';
import { chatRun } from '../../commands/scoped.ts';
import type { CommandCaller, DesktopRegistry } from '../../commands/service.ts';
import { registerPluginCatalog } from '@difm/extensions/tools';
import { assertBearerToken, mcpTokenForm } from '../../external-mcp-elicitation.ts';
import { type ExternalMcp, type PluginControlStore, type ScopedControls, bindPluginSetup, type PluginPackages } from './extensions-adapters.ts';
import { OPENCODE_PROVIDER_KEYS } from '@jini-ai/agent-runtime/provider-env';
import { DEFAULT_PROVIDER_PRESETS } from '@jini-ai/integrations/media-providers/catalog';
import { configureApiKeyProviders } from '@difm/secrets-vault';
import { createNodeGuardedHttpPorts } from '@jini-ai/platform/http/guarded';
import { bindPublicHttpsProbe } from '../../adapters/public-web.ts';
import { pluginKeyDeclarations } from './vault-plugin-declarations.ts';
import type { ObservabilityPort } from '@jini-ai/core/contracts/observability';
import type { DatabaseSync } from 'node:sqlite';

const apiKeyProviders = configureApiKeyProviders(DEFAULT_PROVIDER_PRESETS);
const cliKey = OPENCODE_PROVIDER_KEYS.find(({ providerId }) => providerId === 'opencode');
const providers = cliKey && !apiKeyProviders.some(({ id }) => id === cliKey.providerId)
  ? [...apiKeyProviders, { id: cliKey.providerId, title: cliKey.label, apiKeyConsoleUrl: cliKey.helpUrl }]
  : apiKeyProviders;

export function bindWorkspaceCredentials(ports: {
  db: DatabaseSync; mcp: ExternalMcp; secrets: DesktopSecrets; pluginRefs: PluginSecretRefs; fastApi: FastApiKeys;
  messaging: VaultMessagingConnection; packages: PluginPackages; report: VaultDiagnostics;
  observability?: ObservabilityPort;
  cards: SecretCards; registry: DesktopRegistry; pluginsChanged: () => void; scoped: ScopedControls;
  controlStore: PluginControlStore; health: Parameters<typeof bindPluginSetup>[0]['health'];
}) {
  const { mcp, packages, report } = ports;
  const apiKeys = bindApiKeys<InstalledPackage>({
    ...ports, providers, probePublicHttps: bindPublicHttpsProbe({ ...createNodeGuardedHttpPorts({}), observability: ports.observability }), assertBearerToken,
    packages: { list: packages.list, get: (input) => ({ root: packages.get(input).root }),
      declarations: (plugins) => pluginKeyDeclarations(packages, report, plugins) },
    mcp: {
      credentialRef: mcp.credentialRef, pluginServerId: mcp.pluginServerId, stagePluginServer: mcp.stagePluginServer,
      list: mcp.list, catalog: (input) => {
        const found = mcp.catalog(input);
        return found && { source: { config: found.source.config } };
      },
      attachCredential: mcp.attachCredential, disconnectSecret: mcp.disconnectSecret, disconnectPlugin: mcp.disconnectPlugin,
      externalSources: mcp.externalSources,
      oauthStatus: (server) => {
        if (!server) return 'unavailable';
        const id = mcp.pluginServerId(server);
        if (!mcp.oauthConfigured({ id })) return 'missing';
        return mcp.list().find((source) => source.id === id)?.status === 'sign-in-required' ? 'invalid' : 'connected';
      },
      disconnectOAuth: (server) => { mcp.remove({ id: mcp.pluginServerId(server) }); },
      connectOAuth: async (server) => {
        await mcp.connectPlugin(server);
        if (!mcp.oauthConfigured({ id: mcp.pluginServerId(server) })) throw new Error('Sign-in was incomplete.');
      },
    },
  });
  const keys: VaultPluginStatus<InstalledPackage> = apiKeys.pluginRows;
  const pluginSetup = bindPluginSetup({ ...ports, keys });
  registerPluginCatalog({ ...ports, setup: pluginSetup, changed: ports.pluginsChanged });
  const credentialRequests = bindCredentialRequests<CommandCaller>({
    cards: ports.cards, apiKeys, chatRun, mcpTokenForm, isPublicLabel: (text) => !redactChatCredentials({ text }).secretRedacted,
  });
  return { apiKeys, pluginSetup, credentialRequests };
}
export type CredentialRequests = ReturnType<typeof bindWorkspaceCredentials>['credentialRequests'];
