import { CredentialChanged } from '../core/vault-failure.ts';
import { exactRedactable, tooShortToRedact, secretValue, masterKeyEnv, vaultKeyFiles, type VaultActor, type VaultDiagnostics } from '@difm/contracts';
import type { VaultRedaction, VaultRuntime, VaultSqlite, VaultTrash } from './ports.ts';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { SecretSealerPort, VaultContext, VaultSummary } from '@jini-ai/core/contracts/vault';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { SqlSecretsVaultRepo, type SecretsVaultDatabase } from '@jini-ai/db/secrets-vault';
import { AesGcmSecretSealer, EnvOrFileKeyring, parseSiteKeyHex } from '@jini-ai/platform/secrets';
import { SecretsVaultService } from '@jini-ai/platform/secrets/credential-sets';
import { apiKeysVaultScope, createDesktopVaultStore, vaultMetaParsers } from './desktop-vault.ts';
import { secretsSchema } from './secrets-schema.ts';
import { bindWebsiteLogins, websiteLoginScope } from './website-logins.ts';
// Persisted format constant. Changing this salt makes existing rows unreadable.
const hkdfSalt = 'doitforme/secrets-vault/v1';
const scope = { workspaceId: 'difm', kind: 'vendor', ownerKey: 'desktop-operator', principalId: null, binding: null } as const satisfies VaultContext;

function validateMasterKey({ raw }: { raw: string }): string {
  const parsed = parseSiteKeyHex({ raw });
  if (!parsed.ok || parsed.hex.length !== 64) throw new Error('Invalid DoItForMe master key.');
  return parsed.hex;
}

function makeKeyring({ db, userData, env, rememberSecret }: { db: DatabaseSync; userData: string; env: NodeJS.ProcessEnv; rememberSecret: VaultRedaction['rememberSecret'] }) {
  const keyFilePath = path.join(userData, vaultKeyFiles[0]);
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

function checkedValue({ value, label }: { value: string; label: string }, redactSecrets: VaultRedaction['redactSecrets']) {
  if (!secretValue.safeParse(value).success) throw new Error('Invalid secret value.');
  if (label.includes(value) || redactSecrets({ input: label }, { exactSecrets: [value] }) !== label) {
    throw new Error('Choose a label without credential values.');
  }
  return value;
}

type Write = { label: string; value: string; id?: string; expectedRevision: number | null;
  provider?: string | null; category?: string; worksFor?: readonly string[]; fields?: Record<string, string>; redactInChat?: boolean };
type Attach = (input: { id: string }) => void;
type Replacement = { id: string; expectedRevision: number };
type VaultWrite = Pick<ReturnType<typeof createDesktopVaultStore>, 'repo' | 'kernel'> & { vault: SecretsVaultService };

function validateCredentialFields(fields: Write['fields']) {
  for (const field of Object.values(fields ?? {})) {
    if (field && !secretValue.safeParse(field).success) throw new Error('Invalid credential field.');
  }
}

function tokenInput({ id, expectedRevision, label, value, provider = null, category, worksFor = [], fields, redactInChat }: Write, context: VaultContext, redactSecrets: VaultRedaction['redactSecrets']) {
  const token = checkedValue({ value, label }, redactSecrets);
  validateCredentialFields(fields);
  return {
    ...context, ...(id === undefined ? {} : { id }), expectedRevision, label, provider,
    isDefault: false, meta: { credentialType: provider ? 'vendor' : 'custom', worksFor: [...worksFor], ...(category ? { category } : {}),
      ...(redactInChat && exactRedactable(value) ? { redactInChat: true } : {}) },
    payload: { token, ...(fields ? { fields } : {}) }, hintToken: token,
  };
}

/** "Redact in chat" is off unless the owner turns it on for this secret (owner decision 2026-12-09). */
export function redactsInChat({ meta }: Pick<VaultSummary, 'meta'>) {
  return meta['redactInChat'] === true;
}

function syncRedaction({ id, redact, token, fields }: { id: string; redact: boolean; token: unknown; fields: unknown },
  { rememberSecret, forgetSecret }: VaultRedaction) {
  forgetSecret(id);
  if (!redact) return;
  if (typeof token === 'string') rememberSecret(token, id);
  if (!fields || typeof fields !== 'object') return;
  for (const [field, value] of Object.entries(fields)) {
    if (typeof value === 'string' && /password|token|key|secret|credential/i.test(field)) rememberSecret(value, id);
  }
}

function bindStore({ vault, kernel, repo }: VaultWrite, context: VaultContext, redaction: VaultRedaction) {
  const remember = (id: string, change: Write) =>
    syncRedaction({ id, redact: Boolean(change.redactInChat), token: change.value, fields: change.fields }, redaction);
  const write = async (change: Write, attach?: Attach, replaces?: Replacement) => {
    const input = tokenInput(change, context, redaction.redactSecrets);
    if (!attach && !replaces) {
      const { id } = await vault.put(input);
      remember(id, change);
      return id;
    }
    const record = await vault.prepare(input);
    const id = await kernel.transaction(async () => {
      await repo.put({ record, expectedRevision: null });
      attach?.({ id: record.id });
      if (replaces && !await repo.delete({ workspaceId: context.workspaceId, ...replaces })) throw new Error('The previous secret changed.');
      return record.id;
    });
    remember(id, change);
    return id;
  };
  const read = async ({ id }: { id: string }) => {
    const opened = await vault.get({ ...context, id });
    if (opened) syncRedaction({ id, redact: redactsInChat(opened.summary), token: opened.payload?.['token'], fields: opened.payload?.['fields'] }, redaction);
    return opened;
  };
  return {
    write, read, list: () => vault.list(context),
    delete: async (input: { id: string; expectedRevision: number }) => {
      const removed = await vault.delete({ ...context, ...input });
      if (removed) redaction.forgetSecret(input.id);
      return removed;
    },
    setRedactInChat: async ({ id, expectedRevision, on }: { id: string; expectedRevision: number; on: boolean }) => {
      const opened = await vault.get({ ...context, id });
      if (!opened || opened.summary.revision !== expectedRevision) throw new CredentialChanged();
      if (on && !exactRedactable(opened.payload?.['token'] as string | undefined)) throw new Error(tooShortMessage);
      await vault.patchMeta({ ...context, id, expectedRevision, patch: { redactInChat: on } });
      await read({ id });
    },
  };
}

export const tooShortMessage = tooShortToRedact;

type SecretStore = ReturnType<typeof bindStore>;
function rotateValue({ store, current, expectedRevision, value, fields }: {
  store: SecretStore; current: VaultSummary; expectedRevision: number; value: string; fields?: Record<string, string>;
}) {
  return store.write({ id: current.id, expectedRevision, label: current.label, provider: current.provider,
    value, fields, worksFor: credentialWorksFor(current), redactInChat: redactsInChat(current),
    category: typeof current.meta['category'] === 'string' ? current.meta['category'] : undefined });
}

export function credentialWorksFor({ meta }: VaultSummary): string[] {
  const value = meta['worksFor'];
  return Array.isArray(value) ? value as string[] : [];
}

export function createDesktopSecrets({ db, file, userData, env, trash, sqliteClient, redaction, report }: VaultRuntime & {
  db: DatabaseSync; file: string; userData: string; env: NodeJS.ProcessEnv; sqliteClient: VaultSqlite; trash?: VaultTrash;
}) {
  db.exec(secretsSchema);
  const kernel = sqliteKernel<SecretsVaultDatabase>({ source: sqliteClient({ db, file }) });
  const keyring = makeKeyring({ db, userData, env, rememberSecret: redaction.rememberSecret });
  const repo = new SqlSecretsVaultRepo({ kernel });
  const forScope = (expected: VaultContext) => new SecretsVaultService({
    repo, keyring, sealer: verifiedSealer({ keyring }), metaParsers: vaultMetaParsers,
    authorize: (input) => authorize({ ...input, expected }), now: () => new Date().toISOString(), newId: randomUUID,
  });
  const legacy = bindStore({ kernel, repo, vault: forScope(scope) }, scope, redaction);
  const logins = bindWebsiteLogins({ db, vault: forScope(websiteLoginScope), trash, redaction, report });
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
  const keys = bindStore(createDesktopVaultStore({ db, file, userData, sqliteClient,
    authorize: (input) => authorize({ ...input, expected: apiKeysVaultScope }),
  }), apiKeysVaultScope, redaction);
  return { ...bindSecrets({ legacy, keys, db, trash, report, forget: redaction.forgetSecret }), logins: { ...logins, save: saveLogins } };
}

type Stores = { legacy: SecretStore; keys: SecretStore };

/** Finds which store (API keys or the older secrets scope) holds a live row; rows in Trash are invisible. */
function secretLocator({ legacy, keys, db, trash }: Stores & { db: DatabaseSync; trash?: VaultTrash }) {
  const visible = db.prepare(`SELECT revision FROM secrets_vault WHERE id = ? AND ${trash?.live ?? '1'}`);
  const lookup = db.prepare(`SELECT owner_key AS owner FROM secrets_vault WHERE id = ? AND kind = 'vendor'
    AND principal_id IS NULL AND binding IS NULL AND ${trash?.live ?? '1'} AND ((workspace_id = ? AND owner_key = ?) OR (workspace_id = ? AND owner_key = ?))`);
  const locate = ({ id }: { id: string }) => {
    const row = lookup.get(id, apiKeysVaultScope.workspaceId, apiKeysVaultScope.ownerKey, scope.workspaceId, scope.ownerKey) as
      { owner: string } | undefined;
    return row && (row.owner === apiKeysVaultScope.ownerKey ? keys : legacy);
  };
  return { visible, locate };
}

type Locator = ReturnType<typeof secretLocator>;

function redactionMethods({ legacy, keys, visible, locate, report }: Stores & Locator & { report: VaultDiagnostics }) {
  return {
    loadRedactionSecrets: async () => {
      try {
        for (const store of [legacy, keys]) {
          for (const { id } of (await store.list()).filter((row) => redactsInChat(row) && visible.get(row.id))) {
            await store.read({ id }).catch((error: unknown) => report({ operation: 'vault.prime-secret', error }));
          }
        }
      } catch (error) { report({ operation: 'vault.prime-secrets', error }); }
    },
    /** Re-remember one restored credential; its own toggle decides whether it redacts. */
    primeRedaction: async ({ id }: { id: string }) => { await locate({ id })?.read({ id }); },
    setRedactInChat: async (input: { id: string; expectedRevision: number; on: boolean }) => {
      const store = locate(input);
      if (!store) throw new Error('Secret was removed.');
      await store.setRedactInChat(input);
    },
    /** Visible rows plus whether each value is long enough for exact redaction. Values never leave this adapter. */
    inventory: async () => {
      const rows = (await legacy.list()).concat(await keys.list()).filter(({ id }) => visible.get(id));
      return Promise.all(rows.map(async (row) => {
        const opened = await locate(row)?.read(row).catch((error: unknown) => { report({ operation: 'vault.read-secret', error }); });
        const token = opened?.payload?.['token'];
        return { ...row, redactable: exactRedactable(typeof token === 'string' ? token : undefined) };
      }));
    },
  };
}

function bindSecrets({ legacy, keys, db, trash, report, forget }: Stores & {
  db: DatabaseSync; trash?: VaultTrash; report: VaultDiagnostics; forget: (id: string) => void;
}) {
  const { visible, locate } = secretLocator({ legacy, keys, db, trash });
  return {
    ...redactionMethods({ legacy, keys, visible, locate, report }),
    create: ({ label, value, redactInChat, attach, replaces }: { label: string; value: string; redactInChat?: boolean; attach?: Attach; replaces?: Replacement }) =>
      legacy.write({ label, value, redactInChat, expectedRevision: null }, attach, replaces),
    saveKey: (input: Omit<Write, 'expectedRevision' | 'id'> & { attach?: Attach }) =>
      keys.write({ ...input, expectedRevision: null }, input.attach),
    list: async () => (await legacy.list()).concat(await keys.list()).filter(({ id }) => visible.get(id)),
    rotate: async (input: { id: string; expectedRevision: number; value: string; fields?: Record<string, string> }) => {
      const store = locate(input);
      const current = (await store?.list())?.find(({ id }) => id === input.id);
      if (!store || !current) throw new Error('Secret was removed.');
      // Explain stale edits before the vault's atomic revision check rejects the write.
      if (current.revision !== input.expectedRevision) throw new CredentialChanged();
      const fields = input.fields ?? (store === keys ? await readFields({ store, id: input.id }) : undefined);
      await rotateValue({ store, current, ...input, fields });
    },
    delete: async (input: { id: string; expectedRevision: number }, actor: VaultActor = { actor: 'user' }) => {
      const store = locate(input);
      if (!store) return false;
      if (!trash) return store.delete(input);
      if (visible.get(input.id)?.revision !== input.expectedRevision) throw new CredentialChanged();
      trash.move(input.id, actor);
      forget(input.id);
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

export function publicSecret({ row, usedBy }: { row: VaultSummary & { redactable?: boolean }; usedBy: string[] }) {
  const { id, label, last4, revision } = row;
  const worksFor = credentialWorksFor(row);
  return { id, label, last4, revision, usedBy, ...(worksFor.length ? { worksFor } : {}),
    redactInChat: redactsInChat(row), ...(row.redactable === undefined ? {} : { redactable: row.redactable }) };
}

export type DesktopSecrets = ReturnType<typeof createDesktopSecrets>;
