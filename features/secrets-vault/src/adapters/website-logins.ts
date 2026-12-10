import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { SecretsVaultService } from '@jini-ai/platform/secrets/credential-sets';
import type { VaultContext, VaultSummary } from '@jini-ai/core/contracts/vault';
import { exactRedactable, loginDraft, tooShortToRedact, websiteOrigin, type LoginDraft, type LoginRedactState, type LoginSummary, type LoginWrite, type VaultLoginGrants } from '@difm/contracts';
import type { VaultRedaction, VaultRuntime, VaultTrash } from './ports.ts';
import { websiteLoginSchema } from './secrets-schema.ts';

export const websiteLoginScope = {
  workspaceId: 'difm', kind: 'vendor', ownerKey: 'desktop-website-logins', principalId: null, binding: null,
} as const satisfies VaultContext;

function draftFor(input: LoginDraft) {
  const data = loginDraft.parse(input);
  const { password, ...metadata } = data;
  for (const value of [metadata.name, metadata.note, metadata.username, metadata.url, ...metadata.extraOrigins]) {
    if (value && value.includes(password)) throw new Error('A website password cannot be saved in a public login field.');
  }
  return { ...data, extraOrigins: [...new Set(data.extraOrigins)].filter((site) => site !== websiteOrigin(data.url)) };
}

/** A login's "Redact in chat" toggle. Default off: website passwords are often ordinary words. */
const redactsPassword = (meta: Readonly<Record<string, unknown>> | undefined, password: string) =>
  meta?.['redactInChat'] === true && exactRedactable(password);

/** Toggled-on passwords stay remembered under their login id, so Trash forgets them and restore re-reads them. */
function rememberPassword({ id, password, redact }: { id: string; password: string; redact: boolean }, { rememberSecret, forgetSecret }: Redaction) {
  forgetSecret(id);
  if (!redact) return;
  rememberSecret(password, id);
  // Browser output can contain URL or JSON-escaped representations of the same value.
  try { rememberSecret(encodeURIComponent(password), id); }
  catch (error) { if (!(error instanceof URIError)) throw error; }
  rememberSecret(JSON.stringify(password).slice(1, -1), id);
}

function bindFillPermissions(db: DatabaseSync): VaultLoginGrants {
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

type Redaction = Pick<VaultRedaction, 'rememberSecret' | 'forgetSecret'>;

type LoginReader = (id: string) => Promise<{ data: LoginDraft; row: VaultSummary } | undefined>;

/** The row an edit replaces: refuses a stale revision, and reads the current login so a blank password keeps the old one. */
async function editTarget({ version, read, revision }: { version: LoginWrite['version']; read: LoginReader; revision: (id: string) => unknown }) {
  const id = version?.id ?? randomUUID();
  const expectedRevision = version?.expectedRevision ?? null;
  if (expectedRevision === null) return { id, expectedRevision };
  if (revision(id) !== expectedRevision) throw new Error('The website login changed.');
  return { id, expectedRevision, current: await read(id) };
}

function loginLabel(data: LoginDraft, id: string) {
  return [new URL(data.url).host, data.username, id].filter(Boolean).join(' · ');
}

function bindLoginWrites({ vault, read, revision, redaction }: {
  redaction: Redaction;
  vault: SecretsVaultService; read: LoginReader; revision: (id: string) => unknown;
}) {
  return async ({ version, ...input }: LoginWrite) => {
    const { id, expectedRevision, current } = await editTarget({ version, read, revision });
    const password = input.password ?? current?.data.password;
    if (!password) throw new Error('Enter a website password.');
    const data = draftFor({ ...input, password });
    // Editing keeps the toggle unless the new password is too short to hide.
    const redact = redactsPassword(current?.row.meta, data.password);
    rememberPassword({ id, password: data.password, redact }, redaction);
    const prepared = await vault.prepare({ ...websiteLoginScope, id, expectedRevision,
      provider: null, label: loginLabel(data, id), isDefault: false,
      meta: { credentialType: 'custom', category: 'website-login', worksFor: [], ...(redact ? { redactInChat: true } : {}) }, payload: data });
    return { id, prepared, expectedRevision };
  };
}

export function bindWebsiteLogins({ db, vault, trash, redaction, report }: VaultRuntime & { db: DatabaseSync; vault: SecretsVaultService; trash?: VaultTrash }) {
  db.exec(websiteLoginSchema);
  const visible = db.prepare(`SELECT revision FROM secrets_vault WHERE id = ? AND owner_key = ? AND ${trash?.live ?? '1'}`);
  const stamp = db.prepare(`INSERT INTO website_login_usage VALUES (?, ?) ON CONFLICT(login_id) DO UPDATE SET last_used = excluded.last_used`);
  const usage = db.prepare('SELECT last_used FROM website_login_usage WHERE login_id = ?');
  const revision = (id: string) => visible.get(id, websiteLoginScope.ownerKey)?.revision;
  // Only live rows are remembered: a login in Trash must not keep redacting its password.
  const read = async (id: string) => {
    if (!revision(id)) return;
    const row = await vault.get({ ...websiteLoginScope, id });
    if (!row?.payload || revision(id) !== row.summary.revision) return;
    const data = loginDraft.parse(row.payload);
    rememberPassword({ id, password: data.password, redact: redactsPassword(row.summary.meta, data.password) }, redaction);
    return { data, row: row.summary };
  };
  const summary = (data: LoginDraft, { id, createdAt, revision, meta }: VaultSummary): LoginSummary & LoginRedactState => {
    const { password, ...metadata } = data;
    const lastUsed = usage.get(id)?.last_used as string | undefined;
    return { ...metadata, id, createdAt, revision, lastUsed: lastUsed ?? null,
      redactInChat: redactsPassword(meta, password), redactable: exactRedactable(password) };
  };
  const entries = async () => {
    const rows = await vault.list(websiteLoginScope);
    const opened = await Promise.all(rows.map(({ id }) => read(id)));
    return opened.flatMap((entry) => entry ? [{ summary: summary(entry.data, entry.row), password: entry.data.password }] : []);
  };
  return {
    ...bindFillPermissions(db), entries, read, write: bindLoginWrites({ vault, read, revision, redaction }), revision,
    primeRedaction: async () => {
      for (const { id } of await vault.list(websiteLoginScope)) await read(id).catch((error: unknown) => report({ operation: 'vault.prime-login', error }));
    },
    remove: async ({ id, expectedRevision }: NonNullable<LoginWrite['version']>) => {
      if (revision(id) !== expectedRevision) throw new Error('The website login changed.');
      if (trash) trash.move(id, { actor: 'user' });
      else await vault.delete({ ...websiteLoginScope, id, expectedRevision });
      redaction.forgetSecret(id);
    },
    setRedactInChat: async ({ id, on }: { id: string; on: boolean }) => {
      const entry = await read(id);
      if (!entry) throw new Error('The website login was removed.');
      if (on && !exactRedactable(entry.data.password)) throw new Error(tooShortToRedact);
      await vault.patchMeta({ ...websiteLoginScope, id, expectedRevision: entry.row.revision, patch: { redactInChat: on } });
      await read(id);
    },
    markUsed: (id: string) => { if (revision(id)) stamp.run(id, new Date().toISOString()); },
  };
}
