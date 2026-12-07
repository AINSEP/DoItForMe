import type { DatabaseSync } from 'node:sqlite';
import { createSqliteMcpOAuthVault } from '@difm/mcp-oauth/sqlite';
import { desktopMcpVaultCrypto } from '@difm/secrets-vault/adapters';
import { rememberSecret } from '../../../contracts/redaction.ts';

export function bindDesktopMcpVault({ db, userData, env }: { db: DatabaseSync; userData: string; env: NodeJS.ProcessEnv }) {
  return createSqliteMcpOAuthVault({ db, ...desktopMcpVaultCrypto({ userData, env, rememberSecret }) });
}
