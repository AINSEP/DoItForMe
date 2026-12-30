import { isDeepStrictEqual } from 'node:util';
import type { KeyringPort, SecretSealerPort } from '@jini-ai/core/contracts/vault';
import {
  createHostedGrantFence, createTransactionalHostedGrantWriter, migrateGrant, refreshSealedOAuthGrant,
  type GrantCutover, type GrantKey, type GrantVersion, type IssuanceV2,
} from '@jini-ai/integrations/api-connections';
import { formatAad } from '@jini-ai/platform/secrets';
import { buildVaultAad } from '@jini-ai/platform/secrets/credential-sets';
import type { OAuthTokenSet } from '@jini-ai/oauth';
import type { GrantResult, GrantUse, McpOAuthVault } from '../ports.js';
import type { createGrantRows } from './grant-rows.js';

export const ownerKey = 'desktop-mcp-oauth';
const unavailable = (error?: unknown) => Object.assign(new Error('Stored MCP OAuth credentials could not be read.'), {
  code: error instanceof SyntaxError ? 'OAUTH_GRANT_MALFORMED' : 'OAUTH_GRANT_UNAVAILABLE',
});
const sealFailure = (error?: unknown) => Object.assign(new Error('OAuth credentials could not be verified.'), {
  code: error === undefined ? 'OAUTH_GRANT_SEAL_MISMATCH' : 'OAUTH_GRANT_SEAL_FAILED',
});
const changed = () => new Error('OAuth credentials changed during the operation.');
const reauthorize = () => new Error('This MCP server needs a new browser sign-in.');
const grantAad = ({ owner, server, incarnation, grant }: GrantKey) =>
  formatAad({ kind: 'desktop-mcp-oauth', version: '2', parts: [JSON.stringify([owner, server, incarnation, grant])] });

type Crypto = { workspaceId: string; sealer: SecretSealerPort; keyring: Pick<KeyringPort, 'activeKey'> };
type Payload = { issuance: IssuanceV2; tokens: OAuthTokenSet };
type LegacyEvidence = { issuance?: IssuanceV2; resource?: string };

function bindPayload({ sealer, keyring, workspaceId }: Crypto) {
  const open = async (key: GrantKey, prior: GrantVersion): Promise<Payload> => {
    try {
      return JSON.parse(await sealer.open({ sealed: prior.sealedOAuth }, { aad: grantAad(key) }));
    } catch (error) {
      throw unavailable(error);
    }
  };
  const openLegacy = async (binding: string, sealed: GrantVersion['sealedOAuth']): Promise<LegacyEvidence> => {
    const aad = buildVaultAad({ workspaceId, kind: 'mcp-auth', ownerKey, principalId: null, id: binding, binding });
    try {
      return JSON.parse(await sealer.open({ sealed }, { aad }));
    } catch (error) {
      throw unavailable(error);
    }
  };
  const seal = async (key: GrantKey, payload: Payload) => {
    const aad = grantAad(key);
    try {
      const plaintext = JSON.stringify(payload);
      const sealed = await sealer.seal({ plaintext, key: await keyring.activeKey({}), aad });
      if (await sealer.open({ sealed }, { aad }) === plaintext) return sealed;
    } catch (error) {
      throw sealFailure(error);
    }
    throw sealFailure();
  };
  return { open, openLegacy, seal };
}

type Legacy = Pick<McpOAuthVault, 'read' | 'save'>;
type Rows = ReturnType<typeof createGrantRows>;

function migrationPath(result: GrantCutover | 'retry'): 'current' | 'legacy' {
  if (result === 'reauthorize') throw reauthorize();
  if (result === 'conflict') throw changed();
  return result === 'retry' ? 'legacy' : 'current';
}

function retryDiscovery(error: unknown): 'retry' {
  if (error instanceof Error && 'code' in error && error.code === 'OAUTH_GRANT_DISCOVERY_UNAVAILABLE') return 'retry';
  throw error;
}

async function needsCompatibleRead(discovery: GrantUse['discovery'], openLegacy: () => Promise<LegacyEvidence>) {
  const { configuredIssuer, discoveryUrl, legacyClientKind } = discovery ?? {};
  if (configuredIssuer || discoveryUrl || (discovery && legacyClientKind !== 'static')) return false;
  const { issuance, resource } = (await openLegacy()) ?? {};
  // Old DIFM rows omitted this evidence. Leave that envelope and its login untouched.
  return !issuance?.issuer && (!discovery || resource === undefined);
}

function bindCutover({ store, codec, legacy }: {
  store: ReturnType<typeof createHostedGrantFence>; codec: ReturnType<typeof bindPayload>; legacy: Legacy;
}) {
  return async (key: GrantKey, discovery: GrantUse['discovery']): Promise<'legacy' | 'current' | 'empty'> => {
    const row = await store.read(key);
    if (row.kind === 'empty') return 'empty';
    if (row.kind !== 'sealed') throw unavailable();
    if (row.state !== 'usable') throw reauthorize();
    if (row.schema === 2) return 'current';
    if (await needsCompatibleRead(discovery, () => codec.openLegacy(key.server, row.envelope))) return 'legacy';

    const { configuredIssuer, discoveryUrl, legacyClientKind } = discovery ?? {};
    const result = await migrateGrant(key, {
      store, discovery, configuredIssuer, discoveryUrl,
      openCurrent: async (identity, prior) => (await codec.open(identity, prior)).issuance,
      source: { verified: async (identity, prior) => {
        const { issuance } = await codec.openLegacy(identity.server, prior.sealedOAuth);
        const stored = await legacy.read({ binding: identity.server });
        if (!stored) return null;
        const { client, tokenEndpoint, resource, tokens } = stored.credentials;
        if (issuance?.issuer) {
          return isDeepStrictEqual(issuance.client, client) && issuance.tokenEndpoint === tokenEndpoint &&
            issuance.resource === (resource ?? null) ? issuance : null;
        }
        const evidence = { key: identity, client, tokenEndpoint, scopes: tokens.scopes };
        if (legacyClientKind === 'static') return { kind: 'legacy-static', ...evidence, resource };
        return resource === undefined ? null : { kind: 'legacy-dynamic', ...evidence, resource };
      } },
      reseal: async (_prior, issuance) => {
        const stored = await legacy.read({ binding: key.server });
        if (!stored) throw changed();
        return codec.seal(key, { issuance, tokens: stored.credentials.tokens });
      },
    }).catch(retryDiscovery);
    return migrationPath(result);
  };
}

function bindInstall({ store, codec, keyFor }: {
  store: ReturnType<typeof createHostedGrantFence>; codec: ReturnType<typeof bindPayload>; keyFor: (binding: string) => GrantKey;
}): McpOAuthVault['installGrant'] {
  return async ({ binding, expectedRevision, issuance, tokens, signal }) => {
    const key = keyFor(binding);
    const context = { ...issuance, schema: 2 as const, key };
    const sealedOAuth = await codec.seal(key, { issuance: context, tokens });
    await store.exclusive(key, async (epoch) => {
      let row = await store.read(key);
      if (row.kind !== 'sealed' && row.kind !== 'empty') throw unavailable();
      if (row.revision.grantRevision !== expectedRevision) throw changed();
      signal.throwIfAborted();
      if (row.kind === 'sealed' && row.state === 'in-flight') {
        if (!await store.replace(key, epoch, row, { revoked: true })) throw changed();
        row = { kind: 'empty', revision: { ...row.revision, grantRevision: row.revision.grantRevision + 1 } };
      }
      if (!await store.replace(key, epoch, row, { sealedOAuth, schema: 2 })) throw changed();
    });
  };
}

export function bindHostedGrants({ rows, legacy, crypto }: { rows: Rows; legacy: Legacy; crypto: Crypto }) {
  const store = createHostedGrantFence(createTransactionalHostedGrantWriter(rows.transaction), () => {});
  const codec = bindPayload(crypto);
  const keyFor = (binding: string): GrantKey => ({
    owner: crypto.workspaceId, server: binding, incarnation: binding, grant: 'mcp-oauth',
  });
  const cutover = bindCutover({ store, codec, legacy });
  const pending = new Map<string, Promise<GrantResult>>();

  const use = async ({ binding, signal, discovery, isDue, checkEgress, redeem }: GrantUse): Promise<GrantResult> => {
    const key = keyFor(binding);
    signal.throwIfAborted();
    const path = await cutover(key, discovery);
    if (path !== 'current') return { kind: path };
    const tokens = await refreshSealedOAuthGrant(key, {
      store, isDue, open: codec.open, checkEgress, redeem,
      reseal: async (prior, rotated) => codec.seal(key, { ...(await codec.open(key, prior)), tokens: rotated }),
    });
    return { kind: 'verified', tokens };
  };
  const useGrant = async (input: GrantUse): Promise<GrantResult> => {
    const { binding, signal } = input;
    signal.throwIfAborted();
    let work = pending.get(binding);
    if (!work) {
      work = use(input).finally(() => { pending.delete(binding); });
      pending.set(binding, work);
    }
    const result = await work;
    signal.throwIfAborted();
    return result;
  };
  const save: McpOAuthVault['save'] = async (input) => {
    const key = keyFor(input.binding);
    await store.exclusive(key, async () => {
      const row = await store.read(key);
      if (row.kind !== 'sealed' || row.schema !== 1 || row.state !== 'usable') throw changed();
      await legacy.save(input);
    });
  };

  return { installGrant: bindInstall({ store, codec, keyFor }), useGrant, save };
}
