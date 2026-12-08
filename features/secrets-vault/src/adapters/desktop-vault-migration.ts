import type { DatabaseSync } from 'node:sqlite';

export function migrateDesktopVault({ db }: { db: DatabaseSync }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS secrets_vault (
      workspace_id TEXT NOT NULL,
      id TEXT NOT NULL,
      kind TEXT NOT NULL,
      owner_key TEXT NOT NULL,
      principal_id TEXT,
      binding TEXT,
      provider TEXT,
      label TEXT NOT NULL,
      is_default INTEGER NOT NULL CHECK (is_default IN (0, 1)),
      revision INTEGER NOT NULL CHECK (revision > 0),
      sealed_key_id TEXT,
      sealed_ciphertext TEXT,
      sealed_nonce TEXT,
      sealed_alg TEXT,
      last4 TEXT,
      token_length INTEGER,
      meta TEXT NOT NULL CHECK (json_valid(meta)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (workspace_id, id)
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS secrets_vault_labels
      ON secrets_vault (workspace_id, kind, owner_key, coalesce(principal_id,''), coalesce(provider,''), label);
    CREATE UNIQUE INDEX IF NOT EXISTS secrets_vault_defaults
      ON secrets_vault (workspace_id, kind, owner_key, coalesce(principal_id,''), coalesce(provider,'')) WHERE is_default = 1;
    CREATE INDEX IF NOT EXISTS secrets_vault_scope
      ON secrets_vault (workspace_id, kind, owner_key, principal_id, provider, is_default);
    CREATE INDEX IF NOT EXISTS secrets_vault_promotion
      ON secrets_vault (workspace_id, kind, owner_key, principal_id, provider, updated_at DESC, id DESC);
  `);
}
