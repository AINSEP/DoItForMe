import type { PluginCredentialCard } from '@jini-ai/core/contracts/credentials';
import type { ApiKeyRow } from '@difm/contracts';
import type { ApiKeyProvider, ApiKeyProbe } from './api-key-providers.ts';

export type VaultMcpSource = { label: string } & ({ transport: 'http'; url: string } | { transport: 'stdio'; command: string; args: string[] });
export type VaultMcpServer = { pluginId: string; server: string; config: VaultMcpSource; managedStdio?: {
  oauth: { authorizationEndpoint: string; tokenEndpoint: string; scopes: string[]; authorizationParameters: Record<string, string>; clientSecretLabel: string };
  externalRiskTools: string[];
} };
type Declaration = Omit<ApiKeyRow, 'status' | 'credential'>;
export type KeyDeclaration = Declaration & { provider?: string; target?: string; server?: VaultMcpServer; externalId?: string;
  externalConfig?: VaultMcpSource; card?: PluginCredentialCard; probe?: ApiKeyProbe; credentialAliases?: readonly string[] };

export function externalKeyDeclaration({ id, config }: { id: string; config: VaultMcpSource }): KeyDeclaration {
  const stdio = config.transport === 'stdio';
  return { id: `mcp:${id}`, group: 'plugins', mode: 'key', externalId: id, externalConfig: config, label: config.label,
    keyLabel: stdio ? 'Token' : 'Bearer token',
    description: stdio ? 'Choose the environment variable that the configured MCP server reads.'
      : `Do It For Me sends this token to ${new URL(config.url).origin} when using this MCP server.`,
    fields: stdio ? [{ name: 'envName', label: 'Environment variable name', required: true }] : undefined,
  };
}

export function providerKeyDeclarations(providers: readonly Pick<ApiKeyProvider, 'id' | 'title' | 'requiresApiKey' | 'apiKeyConsoleUrl' | 'probe'>[]): KeyDeclaration[] {
  return providers.map((preset) => ({
    id: `provider:${preset.id}`, provider: preset.id, group: 'providers', label: preset.title,
    mode: preset.requiresApiKey === false ? 'none' : 'key', helpUrl: preset.apiKeyConsoleUrl, probe: preset.probe,
  }));
}
