import { rememberSecret } from '../contracts/redaction.ts';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { createSqliteMcpOAuthVault } from '@difm/mcp-oauth/sqlite';
import { AesGcmSecretSealer, EnvOrFileKeyring } from '@jini-ai/platform/secrets';

const keyEnvironmentName = 'DIFM_VAULT_KEY';

export function omitDesktopVaultKey({ env }: { env: NodeJS.ProcessEnv }) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => name.toUpperCase() !== keyEnvironmentName));
}

export function bindDesktopMcpVault({ db, userData, env }: { db: DatabaseSync; userData: string; env: NodeJS.ProcessEnv }) {
  rememberSecret(env[keyEnvironmentName]?.trim());
  const keyring = new EnvOrFileKeyring({
    env: { read: ({ name }) => env[name] }, envVarName: keyEnvironmentName,
    keyFilePath: path.join(userData, 'vault.key'), hkdfSalt: 'ai.difm.desktop/vault/v1',
    allowFileFallback: true, allowFileAutoGenerate: true,
  });
  return createSqliteMcpOAuthVault({ db, keyring, workspaceId: 'difm', sealer: new AesGcmSecretSealer({ keyring }) });
}
