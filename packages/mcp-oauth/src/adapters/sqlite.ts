import type { DatabaseSync } from 'node:sqlite';
import { createSqliteMcpOAuthVault as createJiniVault } from '@jini-ai/integrations/api-connections/hosted-mcp/sqlite-vault';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';
import type { McpOAuthVault } from '../ports.js';
import { createGrantRows } from './grant-rows.js';
import { bindHostedGrants, ownerKey } from './hosted-grants.js';

type Options = Omit<Parameters<typeof createJiniVault>[0], 'db' | 'table' | 'ownerKey' | 'buildAad'> &
  { db: Pick<DatabaseSync, 'prepare' | 'exec' | 'isTransaction'> };

export function createSqliteMcpOAuthVault(options: Options): McpOAuthVault & { configured: (input: { binding: string }) => boolean } {
  const legacy = createJiniVault({ ...options, table: 'mcp_oauth_vault', ownerKey, buildAad: buildVaultAad });
  const rows = createGrantRows(options.db);
  return {
    read: (input) => rows.read(input.binding).grant.kind === 'empty' ? Promise.resolve(undefined) : legacy.read(input),
    clear: ({ binding }) => { rows.clear(binding); },
    configured: ({ binding }) => {
      const { grant } = rows.read(binding);
      return grant.kind === 'sealed' && grant.state === 'usable';
    },
    grantRevision: ({ binding }) => rows.read(binding).grant.revision.grantRevision,
    ...bindHostedGrants({ rows, legacy, crypto: options }),
  };
}
