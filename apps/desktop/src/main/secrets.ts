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
import { secretsSchema } from './secrets-schema.ts';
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
  const hasRows = db.prepare('SELECT 1 FROM secrets_vault WHERE workspace_id = ? AND owner_key = ? LIMIT 1');
  const read = () => {
    if (override !== undefined) return validateMasterKey({ raw: override });
    if (!existsSync(keyFilePath)) {
      if (hasRows.get(scope.workspaceId, scope.ownerKey)) throw new Error('The DoItForMe master key is missing.');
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

function authorize({ context }: { context: Pick<VaultContext, 'workspaceId' | 'kind' | 'ownerKey' | 'principalId'> }) {
  const { workspaceId, kind, ownerKey, principalId } = context;
  if (workspaceId !== scope.workspaceId || kind !== scope.kind || ownerKey !== scope.ownerKey || principalId !== null) {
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

type Write = { label: string; value: string; id?: string; expectedRevision: number | null };

function tokenInput({ id, expectedRevision, label, value }: Write) {
  const token = checkedValue({ value, label });
  return {
    ...scope, ...(id === undefined ? {} : { id }), expectedRevision, label, provider: null,
    isDefault: false, meta: { credentialType: 'custom', worksFor: [] }, payload: { token }, hintToken: token,
  };
}

export function createDesktopSecrets({ db, file, userData, env }: {
  db: DatabaseSync; file: string; userData: string; env: NodeJS.ProcessEnv;
}) {
  db.exec(secretsSchema);
  const kernel = sqliteKernel<SecretsVaultDatabase>({ source: sqliteClient({ db, file }) });
  const keyring = makeKeyring({ db, userData, env });
  const repo = new SqlSecretsVaultRepo({ kernel });
  const service = new SecretsVaultService({
    repo, keyring, sealer: verifiedSealer({ keyring }), metaParsers: createVaultMetaParsers({}),
    authorize, now: () => new Date().toISOString(), newId: randomUUID,
  });
  const list = () => service.list(scope);
  const create = async ({ label, value, attach }: { label: string; value: string; attach?: (input: { id: string }) => void }) => {
    const input = tokenInput({ label, value, expectedRevision: null });
    rememberSecret(value);
    if (!attach) return (await service.put(input)).id;
    const record = await service.prepare(input);
    return kernel.transaction(async () => {
      await repo.put({ record, expectedRevision: null });
      attach({ id: record.id });
      return record.id;
    });
  };
  const rotate = async ({ id, expectedRevision, value }: { id: string; expectedRevision: number; value: string }) => {
    const current = (await list()).find((row) => row.id === id);
    if (!current) throw new Error('Secret was removed.');
    const input = tokenInput({ id, expectedRevision, label: current.label, value });
    rememberSecret(value);
    await service.put(input);
  };
  const resolve = async ({ id }: { id: string }) => {
    const row = await service.get({ ...scope, id });
    const token = row?.payload?.['token'];
    if (typeof token !== 'string') return undefined;
    rememberSecret(token);
    return token;
  };
  const loadRedactionSecrets = async () => {
    try {
      for (const { id } of await list()) await resolve({ id }).catch(() => {});
    } catch { console.warn('[difm] Could not load saved credential redactions.'); }
  };
  return { create, list, rotate, resolve, loadRedactionSecrets,
    delete: ({ id, expectedRevision }: { id: string; expectedRevision: number }) => service.delete({ ...scope, id, expectedRevision }),
  };
}

export function publicSecret({ row, usedBy }: { row: VaultSummary; usedBy: string[] }) {
  const { id, label, last4, revision } = row;
  return { id, label, last4, revision, usedBy };
}

export type DesktopSecrets = ReturnType<typeof createDesktopSecrets>;
