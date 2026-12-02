export const secretsSchema = `
  CREATE TABLE IF NOT EXISTS secrets_vault (
    workspace_id TEXT NOT NULL, id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, owner_key TEXT NOT NULL,
    principal_id TEXT, binding TEXT, provider TEXT, label TEXT NOT NULL, is_default INTEGER NOT NULL,
    revision INTEGER NOT NULL, sealed_key_id TEXT, sealed_ciphertext TEXT, sealed_nonce TEXT, sealed_alg TEXT,
    last4 TEXT, token_length INTEGER, meta TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY (workspace_id, id)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS difm_vault_default ON secrets_vault
    (workspace_id, kind, owner_key, (principal_id IS NULL), coalesce(principal_id, ''),
     (provider IS NULL), coalesce(provider, '')) WHERE is_default = 1;
  CREATE UNIQUE INDEX IF NOT EXISTS difm_vault_label ON secrets_vault
    (workspace_id, kind, owner_key, (principal_id IS NULL), coalesce(principal_id, ''),
     (provider IS NULL), coalesce(provider, ''), label);
  CREATE INDEX IF NOT EXISTS difm_vault_lookup ON secrets_vault
    (workspace_id, kind, owner_key, principal_id, provider, is_default);
`;

export const websiteLoginSchema = `
  CREATE TABLE IF NOT EXISTS website_login_usage (
    login_id TEXT PRIMARY KEY REFERENCES secrets_vault(id) ON DELETE CASCADE,
    last_used TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS website_login_approvals (
    origin TEXT PRIMARY KEY
  ) STRICT;
`;
