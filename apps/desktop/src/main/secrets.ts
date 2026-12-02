import { liveRecord, type TrashService } from './trash/service.ts';
import { registerTrashTable } from './trash/sql.ts';
import type { TrashActor } from '../contracts/trash.ts';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { redactSecrets, rememberSecret } from '../contracts/redaction.ts';
import type { SecretSealerPort, VaultContext, VaultSummary } from '@jini-ai/core/contracts/vault';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { SqlSecretsVaultRepo, type SecretsVaultDatabase } from '@jini-ai/db/secrets-vault';
import { AesGcmSecretSealer, EnvOrFileKeyring, parseSiteKeyHex } from '@jini-ai/platform/secrets';
import { createVaultMetaParsers, SecretsVaultService } from '@jini-ai/platform/secrets/credential-sets';
import { secretValue } from '../contracts/secrets.ts';
import { apiKeysVaultScope, createDesktopVaultStore } from './desktop-vault.ts';
import { secretsSchema } from './secrets-schema.ts';
import { bindWebsiteLogins, websiteLoginScope } from './website-logins.ts';
import { sqliteClient } from './sqlite-client.ts';

export const masterKeyEnv = 'DIFM_SECRETS_MASTER_KEY';
// Persisted format constant. Changing this salt makes existing rows unreadable.
const hkdfSalt = 'doitforme/secrets-vault/v1';
const scope = { workspaceId: 'difm', kind: 'vendor', ownerKey: 'desktop-operator', principalId: null, binding: null } as const satisfies VaultContext;

function validateMasterKey({ raw }: { raw: string }): string {
  const parsed = parseSiteKeyHex({ raw });
  if (!parsed.ok || parsed.hex.length !== 64) throw new Error('Invalid DoItForMe master key.');
  return parsed.hex;
}

function makeKeyring({ db, userData, env }: { db: DatabaseSync; userData: string; env: NodeJS.ProcessEnv }) {
  const keyFilePath = path.join(userData, 'secrets-master.hex');
  const override = env[masterKeyEnv];
  rememberSecret(override?.trim());
  const hasRows = db.prepare('SELECT 1 FROM secrets_vault WHERE workspace_id = ? AND owner_key IN (?, ?) LIMIT 1');
  const read = () => {
    if (override !== undefined) return validateMasterKey({ raw: override });
    if (!existsSync(keyFilePath)) {
      if (hasRows.get(scope.workspaceId, scope.ownerKey, websiteLoginScope.ownerKey)) throw new Error('The DoItForMe master key is missing.');
      return undefined;
    }
    if (!lstatSync(keyFilePath).isFile()) throw new Error('Invalid DoItForMe master key file.');
    if (process.platform !== 'win32') chmodSync(keyFilePath, 0o600);
    rememberSecret(validateMasterKey({ raw: readFileSync(keyFilePath, 'utf8') }));
  };
  return new EnvOrFileKeyring({
    env: { read }, envVarName: masterKeyEnv, keyFilePath, hkdfSalt,
    allowFileFallback: true, allowFileAutoGenerate: true,
  });
}

function verifiedSealer({ keyring }: { keyring: EnvOrFileKeyring }): SecretSealerPort {
  const sealer = new AesGcmSecretSealer({ keyring });
  return {
    open: sealer.open.bind(sealer),
    seal: async (input) => {
      const sealed = await sealer.seal(input);
      if (await sealer.open({ sealed }, { aad: input.aad }) !== input.plaintext) throw new Error('Secret verification failed.');
      return sealed;
    },
  };
}

function authorize({ context, expected }: { context: Pick<VaultContext, 'workspaceId' | 'kind' | 'ownerKey' | 'principalId'>; expected: VaultContext }) {
  const { workspaceId, kind, ownerKey, principalId } = context;
  if (workspaceId !== expected.workspaceId || kind !== expected.kind || ownerKey !== expected.ownerKey || principalId !== null) {
    throw new Error('Invalid desktop vault scope.');
  }
  return Promise.resolve();
}

function checkedValue({ value, label }: { value: string; label: string }) {
  if (!secretValue.safeParse(value).success) throw new Error('Invalid secret value.');
  if (label.includes(value) || redactSecrets({ input: label }, { exactSecrets: [value] }) !== label) {
    throw new Error('Choose a label without credential values.');
  }
  return value;
}

type Write = { label: string; value: string; id?: string; expectedRevision: number | null;
  provider?: string | null; category?: string; worksFor?: readonly string[]; fields?: Record<string, string> };
type Attach = (input: { id: string }) => void;
type Replacement = { id: string; expectedRevision: number };
type VaultWrite = Pick<ReturnType<typeof createDesktopVaultStore>, 'repo' | 'kernel'> & { vault: SecretsVaultService };

function validateCredentialFields(fields: Write['fields']) {
  for (const field of Object.values(fields ?? {})) {
    if (field && !secretValue.safeParse(field).success) throw new Error('Invalid credential field.');
  }
}

function tokenInput({ id, expectedRevision, label, value, provider = null, category, worksFor = [], fields }: Write, context: VaultContext) {
  const token = checkedValue({ value, label });
  validateCredentialFields(fields);
  return {
    ...context, ...(id === undefined ? {} : { id }), expectedRevision, label, provider,
    isDefault: false, meta: { credentialType: provider ? 'vendor' : 'custom', worksFor: [...worksFor], ...(category ? { category } : {}) },
    payload: { token, ...(fields ? { fields } : {}) }, hintToken: token,
  };
}

function rememberFields(fields: unknown) {
  if (!fields || typeof fields !== 'object') return;
  for (const [field, value] of Object.entries(fields)) {
    if (typeof value === 'string' && /password|token|key|secret|credential/i.test(field)) rememberSecret(value);
  }
}

function bindStore({ vault, kernel, repo }: VaultWrite, context: VaultContext) {
  const write = async (change: Write, attach?: Attach, replaces?: Replacement) => {
    const input = tokenInput(change, context);
    rememberSecret(change.value);
    rememberFields(change.fields);
    if (!attach && !replaces) return (await vault.put(input)).id;
    const record = await vault.prepare(input);
    return kernel.transaction(async () => {
      await repo.put({ record, expectedRevision: null });
      attach?.({ id: record.id });
      if (replaces && !await repo.delete({ workspaceId: context.workspaceId, ...replaces })) throw new Error('The previous secret changed.');
      return record.id;
    });
  };
  return {
    write, list: () => vault.list(context),
    delete: (input: { id: string; expectedRevision: number }) => vault.delete({ ...context, ...input }),
    read: async ({ id }: { id: string }) => {
      const opened = await vault.get({ ...context, id });
      const token = opened?.payload?.['token'];
      if (typeof token === 'string') rememberSecret(token);
      const fields = opened?.payload?.['fields'];
      rememberFields(fields);
      return opened;
    },
  };
}

type SecretStore = ReturnType<typeof bindStore>;
function rotateValue({ store, current, expectedRevision, value, fields }: {
  store: SecretStore; current: VaultSummary; expectedRevision: number; value: string; fields?: Record<string, string>;
}) {
  return store.write({ id: current.id, expectedRevision, label: current.label, provider: current.provider,
    value, fields, worksFor: credentialWorksFor(current),
    category: typeof current.meta['category'] === 'string' ? current.meta['category'] : undefined });
}

export function credentialWorksFor({ meta }: VaultSummary): string[] {
  const value = meta['worksFor'];
  return Array.isArray(value) ? value as string[] : [];
}

export function createDesktopSecrets({ db, file, userData, env, trash }: {
  db: DatabaseSync; file: string; userData: string; env: NodeJS.ProcessEnv; trash?: TrashService;
}) {
  db.exec(secretsSchema);
  const kernel = sqliteKernel<SecretsVaultDatabase>({ source: sqliteClient({ db, file }) });
  const keyring = makeKeyring({ db, userData, env });
  const repo = new SqlSecretsVaultRepo({ kernel });
  const forScope = (expected: VaultContext) => new SecretsVaultService({
    repo, keyring, sealer: verifiedSealer({ keyring }), metaParsers: createVaultMetaParsers({}),
    authorize: (input) => authorize({ ...input, expected }), now: () => new Date().toISOString(), newId: randomUUID,
  });
  const legacy = bindStore({ kernel, repo, vault: forScope(scope) }, scope);
  const logins = bindWebsiteLogins({ db, vault: forScope(websiteLoginScope), trash });
  const saveLogins = async (changes: Parameters<typeof logins.write>[0][]) => {
    const writes = await Promise.all(changes.map(logins.write));
    return kernel.transaction(async () => {
      for (const { id, prepared, expectedRevision } of writes) {
        if (expectedRevision !== null && logins.revision(id) !== expectedRevision) throw new Error('The website login changed.');
        await repo.put({ record: prepared, expectedRevision });
      }
      return writes.map(({ id }) => id);
    });
  };
  const keys = bindStore(createDesktopVaultStore({ db, file, userData,
    authorize: (input) => authorize({ ...input, expected: apiKeysVaultScope }),
  }), apiKeysVaultScope);
  if (trash) registerTrashTable(trash, 'secret', db, 'secrets_vault', {
    title: "CASE WHEN owner_key = 'desktop-website-logins' THEN substr(label, 1, length(label) - 39) ELSE label END",
    kind: "CASE WHEN owner_key = 'desktop-website-logins' THEN 'Website login' ELSE 'Saved credential' END", ownerOnlyRestore: true,
  });
  return { ...bindSecrets({ legacy, keys, db, trash }), logins: { ...logins, save: saveLogins } };
}

function bindSecrets({ legacy, keys, db, trash }: { legacy: SecretStore; keys: SecretStore; db: DatabaseSync; trash?: TrashService }) {
  const visible = db.prepare(`SELECT revision FROM secrets_vault WHERE id = ? AND ${trash ? liveRecord('secret', 'secrets_vault.id') : '1'}`);
  const lookup = db.prepare(`SELECT owner_key AS owner FROM secrets_vault WHERE id = ? AND kind = 'vendor'
    AND principal_id IS NULL AND binding IS NULL AND ${trash ? liveRecord('secret', 'secrets_vault.id') : '1'} AND ((workspace_id = ? AND owner_key = ?) OR (workspace_id = ? AND owner_key = ?))`);
  const locate = ({ id }: { id: string }) => {
    const row = lookup.get(id, apiKeysVaultScope.workspaceId, apiKeysVaultScope.ownerKey, scope.workspaceId, scope.ownerKey) as
      { owner: string } | undefined;
    return row && (row.owner === apiKeysVaultScope.ownerKey ? keys : legacy);
  };
  return {
    loadRedactionSecrets: async () => {
      try {
        for (const store of [legacy, keys]) {
          for (const { id } of await store.list()) await store.read({ id }).catch(() => {});
        }
      } catch { console.warn('[difm] Could not load saved credential redactions.'); }
    },
    create: ({ label, value, attach, replaces }: { label: string; value: string; attach?: Attach; replaces?: Replacement }) =>
      legacy.write({ label, value, expectedRevision: null }, attach, replaces),
    saveKey: (input: Omit<Write, 'expectedRevision' | 'id'> & { attach?: Attach }) =>
      keys.write({ ...input, expectedRevision: null }, input.attach),
    list: async () => (await legacy.list()).concat(await keys.list()).filter(({ id }) => visible.get(id)),
    rotate: async (input: { id: string; expectedRevision: number; value: string; fields?: Record<string, string> }) => {
      const store = locate(input);
      const current = (await store?.list())?.find(({ id }) => id === input.id);
      if (!store || !current) throw new Error('Secret was removed.');
      const fields = input.fields ?? (store === keys ? await readFields({ store, id: input.id }) : undefined);
      await rotateValue({ store, current, ...input, fields });
    },
    delete: async (input: { id: string; expectedRevision: number }, actor: TrashActor = { actor: 'user' }) => {
      const store = locate(input);
      if (!store) return false;
      if (!trash) return store.delete(input);
      if (visible.get(input.id)?.revision !== input.expectedRevision) throw new Error('The credential changed. Reopen the latest version.');
      trash.move('secret', [input.id], actor);
      return true;
    },
    resolve: async (input: { id: string; expectedRevision?: number }): Promise<string | undefined> => {
      const opened = await locate(input)?.read(input);
      if (!visible.get(input.id) || (input.expectedRevision !== undefined && opened?.summary.revision !== input.expectedRevision)) return;
      const token = opened?.payload?.['token'];
      return typeof token === 'string' ? token : undefined;
    },
  };
}

async function readFields({ store, id }: { store: SecretStore; id: string }) {
  return (await store.read({ id }))?.payload?.['fields'] as Record<string, string> | undefined;
}

export function publicSecret({ row, usedBy }: { row: VaultSummary; usedBy: string[] }) {
  const { id, label, last4, revision } = row;
  const worksFor = credentialWorksFor(row);
  return { id, label, last4, revision, usedBy, ...(worksFor.length ? { worksFor } : {}) };
}

export type DesktopSecrets = ReturnType<typeof createDesktopSecrets>;
