import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { SecretsVaultService } from '@jini-ai/platform/secrets/credential-sets';
import type { VaultContext, VaultSummary } from '@jini-ai/core/contracts/vault';
import { loginDraft, websiteOrigin, type LoginDraft, type LoginSummary, type LoginWrite } from '../contracts/logins.ts';
import { redactSecrets, rememberSecret } from '../contracts/redaction.ts';
import { liveRecord, type TrashService } from './trash/service.ts';
import { websiteLoginSchema } from './secrets-schema.ts';

export const websiteLoginScope = {
  workspaceId: 'difm', kind: 'vendor', ownerKey: 'desktop-website-logins', principalId: null, binding: null,
} as const satisfies VaultContext;

export const loginSites = ({ url, extraOrigins }: Pick<LoginDraft, 'url' | 'extraOrigins'>) => [new URL(url).origin, ...extraOrigins];

function draftFor(input: LoginDraft) {
  const data = loginDraft.parse(input);
  rememberPassword(data.password);
  const { password, ...metadata } = data;
  for (const value of [metadata.name, metadata.note, metadata.username, metadata.url, ...metadata.extraOrigins]) {
    if (value && value.includes(password)) throw new Error('A website password cannot be saved in a public login field.');
  }
  return { ...data, extraOrigins: [...new Set(data.extraOrigins)].filter((site) => site !== websiteOrigin(data.url)) };
}

function rememberPassword(password: string) {
  rememberSecret(password);
  // Browser output can contain URL or JSON-escaped representations of the same value.
  try { rememberSecret(encodeURIComponent(password)); } catch { /* Unpaired Unicode surrogate. */ }
  rememberSecret(JSON.stringify(password).slice(1, -1));
}

function bindFillPermissions(db: DatabaseSync) {
  const list = db.prepare('SELECT origin FROM website_login_approvals ORDER BY origin');
  const find = db.prepare('SELECT 1 FROM website_login_approvals WHERE origin = ?');
  const allow = db.prepare('INSERT OR IGNORE INTO website_login_approvals VALUES (?)');
  const revoke = db.prepare('DELETE FROM website_login_approvals WHERE origin = ?');
  return {
    allowed: () => list.all().map(({ origin }) => String(origin)),
    permits: (site: string) => Boolean(find.get(site)),
    permit: (site: string) => { allow.run(site); },
    revoke: (site: string) => { revoke.run(site); },
  };
}

function bindLoginWrites({ vault, read, revision }: {
  vault: SecretsVaultService; read: (id: string) => Promise<{ data: LoginDraft } | undefined>; revision: (id: string) => unknown;
}) {
  return async ({ version, ...input }: LoginWrite) => {
    const id = version?.id ?? randomUUID();
    const expectedRevision = version?.expectedRevision ?? null;
    if (expectedRevision !== null && revision(id) !== expectedRevision) throw new Error('The website login changed.');
    const password = input.password ?? (await read(id))?.data.password;
    if (!password) throw new Error('Enter a website password.');
    const data = draftFor({ ...input, password });
    const prepared = await vault.prepare({ ...websiteLoginScope, id, expectedRevision,
      provider: null, label: [new URL(data.url).host, data.username, id].filter(Boolean).join(' · '), isDefault: false,
      meta: { credentialType: 'custom', category: 'website-login', worksFor: [] }, payload: data });
    return { id, prepared, expectedRevision };
  };
}

export function bindWebsiteLogins({ db, vault, trash }: { db: DatabaseSync; vault: SecretsVaultService; trash?: TrashService }) {
  db.exec(websiteLoginSchema);
  const visible = db.prepare(`SELECT revision FROM secrets_vault WHERE id = ? AND owner_key = ? AND ${trash ? liveRecord('secret', 'secrets_vault.id') : '1'}`);
  const stamp = db.prepare(`INSERT INTO website_login_usage VALUES (?, ?) ON CONFLICT(login_id) DO UPDATE SET last_used = excluded.last_used`);
  const usage = db.prepare('SELECT last_used FROM website_login_usage WHERE login_id = ?');
  const revision = (id: string) => visible.get(id, websiteLoginScope.ownerKey)?.revision;
  const read = async (id: string, includeTrash = false) => {
    if (!includeTrash && !revision(id)) return;
    const row = await vault.get({ ...websiteLoginScope, id });
    if (!row?.payload || (!includeTrash && revision(id) !== row.summary.revision)) return;
    const data = loginDraft.parse(row.payload);
    rememberPassword(data.password);
    return { data, row: row.summary };
  };
  const summary = (data: LoginDraft, { id, createdAt, revision }: VaultSummary): LoginSummary => {
    const { password: _password, ...metadata } = data;
    const lastUsed = usage.get(id)?.last_used as string | undefined;
    return { ...metadata, id, createdAt, revision, lastUsed: lastUsed ?? null };
  };
  const entries = async () => {
    const rows = await vault.list(websiteLoginScope);
    const opened = await Promise.all(rows.map(({ id }) => read(id)));
    return opened.flatMap((entry) => entry ? [{ summary: summary(entry.data, entry.row), password: entry.data.password }] : []);
  };
  return {
    ...bindFillPermissions(db), entries, read, write: bindLoginWrites({ vault, read, revision }), revision,
    primeRedaction: async () => {
      for (const { id } of await vault.list(websiteLoginScope)) await read(id, true).catch(() => {});
    },
    remove: async ({ id, expectedRevision }: NonNullable<LoginWrite['version']>) => {
      if (revision(id) !== expectedRevision) throw new Error('The website login changed.');
      if (trash) trash.move('secret', [id], { actor: 'user' });
      else await vault.delete({ ...websiteLoginScope, id, expectedRevision });
    },
    markUsed: (id: string) => { if (revision(id)) stamp.run(id, new Date().toISOString()); },
  };
}

export function publicLoginText(input: string) {
  return redactSecrets({ input }, { policy: 'exact-only' });
}
