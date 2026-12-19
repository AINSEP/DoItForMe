import type { DatabaseSync } from 'node:sqlite';
import type { KeyringPort, SealedSecret, SecretSealerPort } from '@jini-ai/core/contracts/vault';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';
import { z } from 'zod';
import type { McpOAuthCredentials, McpOAuthVault } from '../ports.js';

const credentialsSchema = z.object({
  client: z.object({ clientId: z.string(), clientSecret: z.string().optional(),
    authMethod: z.enum(['none', 'client_secret_basic', 'client_secret_post']) }),
  tokenEndpoint: z.url(),
  resource: z.url().optional(),
  tokens: z.object({ accessToken: z.string(), expiresAt: z.iso.datetime({ offset: true }).nullable(),
    refreshToken: z.string().nullable(), scopes: z.array(z.string()), tokenType: z.string() }),
});

const unreadableCredentials = 'Stored MCP OAuth credentials could not be read.';

function parseLegacyJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    // A syntax error can include part of the decrypted credential data.
    throw new Error(unreadableCredentials);
  }
}

/** Open the original DIFM payload with its existing binding and without rewriting the row. */
async function readLegacyCredentials({ envelope, sealer, aad }: {
  envelope: string; sealer: SecretSealerPort; aad: ReturnType<typeof buildVaultAad>;
}): Promise<McpOAuthCredentials> {
  const sealed = parseLegacyJson(envelope) as SealedSecret;
  const plaintext = await sealer.open({ sealed }, { aad });
  const result = credentialsSchema.safeParse(parseLegacyJson(plaintext));
  if (!result.success) throw new Error(unreadableCredentials);
  return result.data;
}

export function createSqliteMcpOAuthVault({ db, sealer, keyring, workspaceId }: {
  db: Pick<DatabaseSync, 'prepare'>; sealer: SecretSealerPort; keyring: Pick<KeyringPort, 'activeKey'>; workspaceId: string;
}): McpOAuthVault & { configured: (input: { binding: string }) => boolean } {
  const exists = db.prepare('SELECT 1 FROM mcp_oauth_vault WHERE binding = ?');
  const read = db.prepare('SELECT envelope, revision FROM mcp_oauth_vault WHERE binding = ?');
  const insert = db.prepare('INSERT INTO mcp_oauth_vault (binding, envelope, revision) VALUES (?, ?, 1) ON CONFLICT DO NOTHING');
  const update = db.prepare('UPDATE mcp_oauth_vault SET envelope = ?, revision = revision + 1 WHERE binding = ? AND revision = ?');
  const remove = db.prepare('DELETE FROM mcp_oauth_vault WHERE binding = ?');
  const aad = ({ binding }: { binding: string }) =>
    buildVaultAad({ workspaceId, kind: 'mcp-auth', ownerKey: 'desktop-mcp-oauth', principalId: null, id: binding, binding });
  return {
    configured: ({ binding }) => Boolean(exists.get(binding)),
    read: async ({ binding }) => {
      const row = read.get(binding) as { revision: number; envelope: string } | undefined;
      if (!row) return;
      const credentials = await readLegacyCredentials({ envelope: row.envelope, sealer, aad: aad({ binding }) });
      return { revision: row.revision, credentials };
    },
    save: async ({ binding, expectedRevision, credentials, signal }) => {
      const key = await keyring.activeKey({});
      const plaintext = JSON.stringify(credentialsSchema.parse(credentials));
      const associatedData = aad({ binding });
      const sealed = await sealer.seal({ plaintext, key, aad: associatedData });
      if (await sealer.open({ sealed }, { aad: associatedData }) !== plaintext) throw new Error('OAuth credentials could not be verified.');
      const envelope = JSON.stringify(sealed);
      signal.throwIfAborted();
      const write = expectedRevision === null ? insert.run(binding, envelope) : update.run(envelope, binding, expectedRevision);
      if (!write.changes) throw new Error('OAuth credentials changed during the operation.');
    },
    clear: ({ binding }) => { remove.run(binding); },
  };
}
