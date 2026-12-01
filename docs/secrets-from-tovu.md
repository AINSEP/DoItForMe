# Secrets: how Tovu/Jini store keys

2026-11-30 · From the Tovu session (tovu-ad), researched over Jini and Tovu main. Verify line numbers before relying on them.

## Storage: no OS keychain
- One SQL table, `secrets_vault`. The adapter is Jini `packages/db/src/secrets-vault/repo.sql.ts`.
- Each row has:
  - scope: workspace, kind, owner, principal, binding, provider, label, is_default;
  - a revision number;
  - the sealed secret: key id, ciphertext, nonce, algorithm;
  - last4, token length, and other metadata.
- Kinds are defined in `core/src/contracts/vault/records.ts`.
- Encryption: `platform/src/secrets/secret-sealer.aesgcm.ts`.
  - AES-256-GCM with a fresh 12-byte IV and a 16-byte tag.
  - The key comes from HKDF-SHA256 on every call.
  - Required AAD ties each ciphertext to its row (`credential-sets/vault.aad.ts`), so ciphertext can't be swapped between rows.
- The master key comes from `EnvOrFileKeyring` (`platform/src/secrets/keyring.env.ts`): an environment variable first, then a hex file. Tovu calls it the "Site Key": `TOVU_SITE_KEY`, or `~/.tovu/site-keys/<id>.hex`, mode 0600.
- **The HKDF salt is frozen. Changing it makes every existing secret unreadable.**

## Secrets page and API
- Tovu `apps/admin/src/features/security/Security.tsx` has tabs for Access Tokens, Site Key and Other credentials.
- The API is Jini `packages/cms/src/admin-http/routes/system/custom-credentials.ts`: list, create, replace (rotate) and delete.
- It returns summaries only. The mask is the length, plus the last 4 characters only when the value is 12 or more characters (`platform/src/secrets/credential-token.ts`).
- Writes are compare-and-swap on `expectedRevision`. Every new seal is decrypted again and checked before it's saved.
- **References, not values:** agents pass `credentialLabel` or `credentialId`. External MCP rows store `env_secret_id` and `oauth_secret_id`. Values are decrypted only on the server, at send time (`integrations/src/custom-credentials/credentialed-request.ts`).

## MCP, plugins and BYOK
- The `credential_save` tool (`agent-plugins/src/connect/credential-save-tool.ts`) takes only non-secret details from the model. It renders a secret card (`ui/src/features/mcp-ui/credential-card.ts`) whose `secret: true` field never carries a value.
- The person types the key, it goes straight to the server and is sealed. **The model never sees it.**
- The MCP save form is `mcp/src/external/save-form.ts`.
- BYOK is a `personal-execution` vault row per admin.

## What to reuse (published @jini-ai/* 0.7.3-next.2 and later)
- **Reuse:**
  - `platform/secrets`: the sealer, keyring and AAD;
  - `platform/secrets/credential-sets` (`SecretsVaultService`);
  - `core/contracts/vault`;
  - `db` secrets-vault adapter;
  - `integrations` credentialed requests and cards;
  - `agent-plugins/connect`;
  - the ui mcp-ui secret card;
  - ui-kit `SecretInput`;
  - core exact-secret redaction.
- **Tovu-only:** Site Key sourcing and its UI, the DDL, Shared Keys, and backup policy.

## Gotchas
- **Do not use Electron safeStorage or the OS keychain.** In Tovu (`apps/desktop/src/desktop-auth.ts:10-19`), `isEncryptionAvailable()` returned true, then a blocking keychain dialog froze the app. The code comment says "Do not reintroduce OS credential storage".
- Exports and shares exclude the vault table and key file. Logs say "secret values omitted". Errors never quote the decrypt error text.
- A past bug: a malformed key file produced a key computable from public constants. Validate the key file strictly, with one parser.

## Plan for DIFM
1. Use `AesGcmSecretSealer` + `EnvOrFileKeyring` from `@jini-ai/platform/secrets`, plus `SecretsVaultService` and the db secrets-vault adapter. No custom crypto.
2. The master key is a 32-byte hex file (0600) in userData, with an environment variable override. Choose a DIFM HKDF salt and **freeze it**.
3. Store the vault table in `app.db`. Always use row-bound AAD and `expectedRevision`, and return only the last-4 hint.
4. Tools and the model hold only ids and labels. Decrypt at send time. Collect keys with secret cards or `SecretInput`.
5. Exclude the vault table and key file from exports. Run all logs through exact-secret redaction.
