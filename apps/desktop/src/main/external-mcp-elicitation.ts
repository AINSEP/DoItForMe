import { assertBearerToken, callWithCredential as credentialCall } from './composition/bridges/extensions-adapters.ts';
import { secretCardApp, tokenField, type SecretCards } from './composition/bridges/vault-cards.ts';
import type { VaultScopedWrites } from './composition/bridges/vault-ports.ts';

export { assertBearerToken };
export type CredentialTools = { cards: SecretCards; secrets: Pick<VaultScopedWrites, 'create'> };

export function mcpTokenForm({ label, url }: { label: string; url: string }) {
  return {
    app: secretCardApp, title: `API key for ${label}`,
    description: `Save an API key for ${new URL(url).origin}. DoItForMe will send it to this MCP server as a bearer token.`,
    fields: [tokenField], submitLabel: 'Save key',
  };
}

export function callWithCredential({ credentials, ...ports }: Omit<Parameters<typeof credentialCall>[0], 'credentials'> & { credentials?: CredentialTools }) {
  return credentialCall({ ...ports, credentials: credentials && {
    ask: async ({ context, options, id, label, url, attach }) => {
      const result = await credentials.cards.ask({ context, options, request: {
        form: mcpTokenForm({ label, url }),
        save: ({ value, signal }) => {
          assertBearerToken({ value });
          return credentials.secrets.create({ label: `${label} (${id.slice(0, 8)})`, value,
            attach: ({ id: credentialId }) => attach({ id: credentialId, signal }),
          });
        },
      } });
      return result.credentialId;
    },
  } });
}
