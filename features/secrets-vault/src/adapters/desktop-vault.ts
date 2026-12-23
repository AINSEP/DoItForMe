import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { SqlSecretsVaultRepo, type SecretsVaultDatabase } from '@jini-ai/db/secrets-vault';
import { AesGcmSecretSealer, EnvOrFileKeyring } from '@jini-ai/platform/secrets';
import { createVaultMetaParsers, SecretsVaultService, type VaultServiceDeps } from '@jini-ai/platform/secrets/credential-sets';
import type { DatabaseSync } from 'node:sqlite';
import { vaultKeyFiles, mcpVaultKeyEnv } from '@difm/contracts';
import type { VaultSqlite } from './ports.ts';
import { migrateDesktopVault } from './desktop-vault-migration.ts';

type Ports = { db: DatabaseSync; file: string; sqliteClient: VaultSqlite; userData: string; authorize: VaultServiceDeps['authorize'] };

export const apiKeysVaultScope = {
  workspaceId: 'desktop', kind: 'vendor', ownerKey: 'desktop-api-keys', principalId: null, binding: null,
} as const;

const defaultParsers = createVaultMetaParsers({});

/** Vendor rows also carry the owner's per-secret "Redact in chat" switch; every other field keeps Jini's checks. */
export const vaultMetaParsers = createVaultMetaParsers({}, { parsers: {
  vendor: ({ meta, provider }) => {
    if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) return defaultParsers.vendor({ meta, provider });
    const { redactInChat, ...rest } = meta as Record<string, unknown>;
    if (redactInChat !== undefined && typeof redactInChat !== 'boolean') throw new Error('Invalid redaction setting.');
    const parsed = defaultParsers.vendor({ meta: rest, provider });
    return redactInChat === undefined ? parsed : { ...parsed, redactInChat };
  },
} });

export function createDesktopVaultStore({ db, file, userData, authorize, sqliteClient }: Ports) {
  migrateDesktopVault({ db });
  const initialized = db.prepare(`SELECT 1 FROM secrets_vault WHERE workspace_id = ?
    AND (owner_key = ? OR owner_key LIKE 'messaging:%' OR owner_key = 'task-event-links') AND sealed_key_id IS NOT NULL LIMIT 1`)
    .get(apiKeysVaultScope.workspaceId, apiKeysVaultScope.ownerKey);
  // The HKDF salt is part of the vault format. Changing it prevents existing credentials from opening.
  const keyring = new EnvOrFileKeyring({
    env: { read: () => undefined }, envVarName: mcpVaultKeyEnv, keyFilePath: path.join(userData, vaultKeyFiles[1]),
    allowFileFallback: true, allowFileAutoGenerate: !initialized, hkdfSalt: 'ai.difm.desktop.vault.v1',
  });
  const kernel = sqliteKernel<SecretsVaultDatabase>({ source: sqliteClient({ db, file }) });
  const repo = new SqlSecretsVaultRepo({ kernel });
  const vault = new SecretsVaultService({
    repo, keyring, sealer: new AesGcmSecretSealer({ keyring }), authorize,
    metaParsers: vaultMetaParsers, now: () => new Date().toISOString(), newId: randomUUID,
  });
  return { vault, kernel, repo };
}

export function createDesktopVault(ports: Ports) {
  return createDesktopVaultStore(ports).vault;
}
