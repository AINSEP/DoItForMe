import { randomBytes } from 'node:crypto';
import type { VaultContext, VaultMeta, VaultQuery } from '@jini-ai/core/contracts/vault';
import { createDesktopVault } from '@difm/secrets-vault/adapters';
import { rememberSecret } from '../../../contracts/redaction.ts';
import { openDesktopDatabase, type DatabaseDiagnostics } from '../../desktop-database.ts';
import { sqliteClient } from '../../sqlite-client.ts';

const scope = { workspaceId: 'desktop', kind: 'vendor', ownerKey: 'task-event-links', principalId: null, binding: 'task-event-links' } as const;
const provider = 'task-event-links';
const overlapMs = 24 * 60 * 60 * 1000;
type Profile = 'standard' | 'github';
type PreviousKey = { secret: string; expiresAt: number };
type State = { current: string; unseen: boolean; previous: PreviousKey[]; revision: number };

function authorized(context: VaultContext | VaultQuery) {
  return context.workspaceId === scope.workspaceId && context.kind === scope.kind && context.ownerKey === scope.ownerKey
    && context.principalId === null && 'binding' in context && context.binding === scope.binding;
}

function openVault(userData: string, diagnostics?: DatabaseDiagnostics) {
  const storage = openDesktopDatabase({ userData, name: 'app.db' }, { diagnostics });
  try {
    const vault = createDesktopVault({ ...storage, userData, sqliteClient, authorize: async ({ context }) => {
      if (!authorized(context)) throw new Error('Event link credential scope is unavailable.');
    } });
    return { vault, close: () => storage.db.close() };
  } catch (error) {
    storage.db.close();
    throw error;
  }
}

function newSecret(profile: Profile) {
  const bytes = randomBytes(32);
  const secret = profile === 'standard' ? 'whsec_' + bytes.toString('base64') : bytes.toString('base64url');
  rememberSecret(secret);
  return secret;
}

function decodeKey(secret: string, profile: Profile) {
  rememberSecret(secret);
  return profile === 'standard' ? Buffer.from(secret.slice(6), 'base64') : Buffer.from(secret);
}

function previousKeys(payload: VaultMeta): PreviousKey[] {
  if (typeof payload.previous === 'string' && typeof payload.expiresAt === 'number') {
    return [{ secret: payload.previous, expiresAt: payload.expiresAt }];
  }
  if (!Array.isArray(payload.previous)) return [];
  return payload.previous.flatMap((key) => {
    if (!key || typeof key !== 'object' || Array.isArray(key)) return [];
    const { secret, expiresAt } = key;
    return typeof secret === 'string' && typeof expiresAt === 'number' ? [{ secret, expiresAt }] : [];
  });
}

function unexpired(previous: State['previous'], now: number) {
  return previous.filter(({ expiresAt }) => now < expiresAt);
}

export function activeEventKeys(state: Pick<State, 'current' | 'previous'>, profile: Profile, now: number) {
  return [decodeKey(state.current, profile), ...unexpired(state.previous, now).map(({ secret }) => decodeKey(secret, profile))];
}

function bindCredentialStore(vault: ReturnType<typeof openVault>['vault']) {
  return {
    read: async (id: string): Promise<State | undefined> => {
      const record = await vault.get({ ...scope, id }, { provider });
      const payload = record?.payload;
      if (!payload || typeof payload.current !== 'string') return;
      return { current: payload.current, unseen: payload.unseen === true,
        previous: previousKeys(payload), revision: record.summary.revision };
    },
    write: async (id: string, expectedRevision: number | null, payload: Omit<State, 'revision'>) => {
      // Vault labels are unique, so the link id keeps a second link's label apart.
      await vault.put({ ...scope, id, label: `Event link ${id}`, provider, expectedRevision,
        meta: { credentialType: 'vendor', worksFor: [provider] }, payload });
    },
    remove: async (id: string, expectedRevision: number) => {
      await vault.delete({ ...scope, id, expectedRevision });
    },
  };
}

function bindSecretChanges(store: ReturnType<typeof bindCredentialStore>, now: () => number) {
  return {
    create: (id: string, profile: Profile) =>
      store.write(id, null, { current: newSecret(profile), unseen: true, previous: [] }),
    replace: async (id: string, profile: Profile, endNow: boolean) => {
      const state = await store.read(id);
      if (!state) throw new Error('Event link credential is unavailable.');
      const at = now();
      const previous = endNow ? [] : [...unexpired(state.previous, at), { secret: state.current, expiresAt: at + overlapMs }];
      await store.write(id, state.revision, { current: newSecret(profile), unseen: true, previous });
    },
    endOverlap: async (id: string) => {
      const state = await store.read(id);
      if (!state?.previous.length) return;
      await store.write(id, state.revision, { current: state.current, unseen: state.unseen, previous: [] });
    },
    remove: async (id: string) => {
      const state = await store.read(id);
      if (state) await store.remove(id, state.revision);
    },
  };
}

export function bindEventLinkVault({ userData, now = Date.now, diagnostics }: { userData: string; now?: () => number; diagnostics?: DatabaseDiagnostics }) {
  const { vault, close } = openVault(userData, diagnostics);
  const store = bindCredentialStore(vault);
  return {
    ...bindSecretChanges(store, now), close,
    keys: async ({ id, profile }: { id: string; profile: Profile }) => {
      const state = await store.read(id);
      if (!state) throw new Error('Event link credential is unavailable.');
      return activeEventKeys(state, profile, now());
    },
    status: async (id: string) => {
      const state = await store.read(id);
      return { unseen: state?.unseen === true, overlap: Boolean(state && unexpired(state.previous, now()).length) };
    },
    reveal: async (id: string) => {
      const state = await store.read(id);
      if (!state?.unseen) return;
      const { revision, ...payload } = state;
      await store.write(id, revision, { ...payload, unseen: false, previous: unexpired(payload.previous, now()) });
      rememberSecret(state.current);
      return state.current;
    },
  };
}
