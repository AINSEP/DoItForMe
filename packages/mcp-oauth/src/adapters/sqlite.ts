import { createSqliteMcpOAuthVault as createJiniVault } from '@jini-ai/integrations/api-connections/hosted-mcp/sqlite-vault';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';

type Options = Pick<Parameters<typeof createJiniVault>[0], 'db' | 'sealer' | 'keyring' | 'workspaceId'>;

export function createSqliteMcpOAuthVault(options: Options) {
  return createJiniVault({
    ...options,
    table: 'mcp_oauth_vault',
    ownerKey: 'desktop-mcp-oauth',
    buildAad: buildVaultAad,
  });
}
