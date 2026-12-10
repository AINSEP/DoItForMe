import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { VaultLoginGrants } from '@difm/contracts';
import { createDesktopSecrets } from '../adapters/secrets.ts';
import type { VaultSqlite } from '../adapters/ports.ts';
import type { VaultCredentialFixture } from './types.ts';

/** Always creates a fresh on-disk profile and never reads the caller's environment. */
export function sqliteVaultFixture(sqliteClient: VaultSqlite): VaultCredentialFixture & { grants: VaultLoginGrants } {
  const userData = mkdtempSync(path.join(tmpdir(), 'difm-vault-contract-'));
  const file = path.join(userData, 'app.db');
  const db = new DatabaseSync(file);
  const close = () => {
    try { db.close(); } finally { rmSync(userData, { recursive: true, force: true }); }
  };
  try {
    const secrets = createDesktopSecrets({ db, file, userData, sqliteClient, env: {},
      redaction: { rememberSecret: () => {}, forgetSecret: () => {}, redactSecrets: ({ input }) => input },
      report: () => {},
    });
    return { use: { resolve: secrets.resolve }, create: secrets.create, rotate: secrets.rotate, delete: secrets.delete,
      grants: secrets.logins, close };
  } catch (error) {
    close();
    throw error;
  }
}
