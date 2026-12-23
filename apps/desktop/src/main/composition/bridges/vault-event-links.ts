import { randomBytes } from 'node:crypto';
import type { VaultContext, VaultQuery } from '@jini-ai/core/contracts/vault';
import { createDesktopVault } from '@difm/secrets-vault/adapters';
import { rememberSecret } from '../../../contracts/redaction.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { sqliteClient } from '../../sqlite-client.ts';

const scope = { workspaceId: 'desktop', kind: 'vendor', ownerKey: 'task-event-links', principalId: null, binding: 'task-event-links' } as const;
const provider = 'task-event-links';
const overlapMs = 24 * 60 * 60 * 1000;
type Profile = 'standard' | 'github';
type State = { current: string; unseen: boolean; previous: string | null; expiresAt: number; revision: number };

function authorized(context: VaultContext | VaultQuery) {
  return context.workspaceId === scope.workspaceId && context.kind === scope.kind && context.ownerKey === scope.ownerKey
    && context.principalId === null && 'binding' in context && context.binding === scope.binding;
}

function openVault(userData: string) {
  const storage = openDesktopDatabase({ userData, name: 'app.db' });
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

export function activeEventKeys(state: Pick<State, 'current' | 'previous' | 'expiresAt'>, profile: Profile, now: number) {
  const current = decodeKey(state.current, profile);
  return state.previous !== null && now < state.expiresAt ? [current, decodeKey(state.previous, profile)] : [current];
}

function bindCredentialStore(vault: ReturnType<typeof openVault>['vault']) {
  return {
    read: async (id: string): Promise<State | undefined> => {
      const record = await vault.get({ ...scope, id }, { provider });
      const payload = record?.payload;
      if (!payload || typeof payload.current !== 'string') return;
      return { current: payload.current, unseen: payload.unseen === true,
        previous: typeof payload.previous === 'string' ? payload.previous : null,
        expiresAt: typeof payload.expiresAt === 'number' ? payload.expiresAt : 0, revision: record.summary.revision };
    },
    write: async (id: string, expectedRevision: number | null, payload: Omit<State, 'revision'>) => {
      await vault.put({ ...scope, id, label: 'Event link', provider, expectedRevision,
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
      store.write(id, null, { current: newSecret(profile), unseen: true, previous: null, expiresAt: 0 }),
    replace: async (id: string, profile: Profile, endNow: boolean) => {
      const state = await store.read(id);
      if (!state) throw new Error('Event link credential is unavailable.');
      await store.write(id, state.revision, { current: newSecret(profile), unseen: true,
        previous: endNow ? null : state.current, expiresAt: endNow ? 0 : now() + overlapMs });
    },
    endOverlap: async (id: string) => {
      const state = await store.read(id);
      if (!state?.previous) return;
      await store.write(id, state.revision, { current: state.current, unseen: state.unseen, previous: null, expiresAt: 0 });
    },
    remove: async (id: string) => {
      const state = await store.read(id);
      if (state) await store.remove(id, state.revision);
    },
  };
}

export function bindEventLinkVault({ userData, now = Date.now }: { userData: string; now?: () => number }) {
  const { vault, close } = openVault(userData);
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
      return { unseen: state?.unseen === true, overlap: Boolean(state?.previous && now() < state.expiresAt) };
    },
    reveal: async (id: string) => {
      const state = await store.read(id);
      if (!state?.unseen) return;
      const { revision, ...payload } = state;
      await store.write(id, revision, { ...payload, unseen: false });
      rememberSecret(state.current);
      return state.current;
    },
  };
}
