import { lstat, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { createAgentPluginLayout } from '@jini-ai/agent-plugins/lifecycle';
import { parseRootKeyHex } from '@jini-ai/platform/secrets';
import { pluginId } from '@difm/contracts';
import { masterKeyEnv, mcpVaultKeyEnv } from '@difm/contracts';
import { optionalPathInfo } from './disk.ts';
import { databaseNames, keyNames, pluginFiles, pluginRoots, sha256, type BackupFile } from './archive.ts';

type KeyName = typeof keyNames[number];
type Entry = { name: string; size: number; sha256: string };
const databaseTables = { 'app.db': ['app_settings', 'library_items', 'plugin_installs'], 'chats.db': ['ai_chats', 'ai_chat_messages'] };
const secretTables = ['plugin_control_approvals', 'plugin_control_grants', 'plugin_control_connections', 'mcp_secret_refs', 'plugin_secret_refs', 'secrets_vault', 'mcp_oauth_vault'];
const overrideNames = { 'secrets-master.hex': masterKeyEnv, 'vault.key': mcpVaultKeyEnv, 'app-vault-key.hex': undefined };

function tableExists(db: DatabaseSync, table: string) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(table));
}

function libraryItems(db: DatabaseSync) {
  return db.prepare('SELECT DISTINCT sha256, size FROM library_items').all() as { sha256: string; size: number }[];
}

function validateSqlite(db: DatabaseSync, name: typeof databaseNames[number]) {
  if (db.prepare('PRAGMA integrity_check(1)').get()?.['integrity_check'] !== 'ok'
    || db.prepare('PRAGMA foreign_key_check').get()
    || !databaseTables[name].every((table) => tableExists(db, table))) {
    throw new Error('A backup database failed integrity verification.');
  }
}

function scrubVault(db: DatabaseSync) {
  db.exec('PRAGMA secure_delete = ON');
  for (const table of secretTables) {
    if (tableExists(db, table)) db.exec(`DELETE FROM ${table}`);
  }
  // Rebuild the file so deleted records and old page contents are absent from the archive.
  db.exec('VACUUM');
}

function neededKeys(db: DatabaseSync): KeyName[] {
  const keys: KeyName[] = [];
  if (tableExists(db, 'secrets_vault')) {
    const encrypted = db.prepare('SELECT 1 FROM secrets_vault WHERE workspace_id = ? AND sealed_key_id IS NOT NULL LIMIT 1');
    if (encrypted.get('difm')) keys.push('secrets-master.hex');
    if (encrypted.get('desktop')) keys.push('app-vault-key.hex');
  }
  if (tableExists(db, 'mcp_oauth_vault') && db.prepare('SELECT 1 FROM mcp_oauth_vault LIMIT 1').get()) keys.push('vault.key');
  return keys;
}

function keyHex(raw: string, name: KeyName) {
  const parsed = parseRootKeyHex({ raw });
  if (!parsed.ok || (name === 'secrets-master.hex' && parsed.hex.length !== 64)) throw new Error('A workspace vault key is invalid.');
  return parsed.hex.toLowerCase();
}

function overrideFor(name: KeyName, env: NodeJS.ProcessEnv) {
  const variable = overrideNames[name];
  return variable && (name === 'secrets-master.hex' ? env[variable] : env[variable] || undefined);
}

async function keyFile(root: string, name: KeyName) {
  const file = path.join(root, name);
  const info = await optionalPathInfo(file);
  if (!info?.isFile() || info.size > 4096) throw new Error('A workspace vault key is missing or invalid.');
  return readFile(file, 'utf8');
}

type PluginPayload = { id: string; root: string; family: 'agent' | 'regular'; bundled?: true; digest?: string; mcpServers?: unknown[]; contributions?: unknown };
type PluginRow = { id: string; payload: string };

function packageRoot({ record, userData }: { record: PluginPayload; userData: string }) {
  const { id, root, family } = record;
  pluginId.parse(id);
  const agent = createAgentPluginLayout({ root: path.resolve(userData, 'agent-plugins') }).forWorkspace({ workspaceId: 'difm' });
  const directory = family === 'agent' ? agent.pluginPackagesDir({ pluginId: id }) : path.join(userData, 'plugins', id);
  const expectedParent = path.relative(userData, directory).split(path.sep).join('/');
  const prefix = expectedParent + '/';
  if (!root.startsWith(prefix) || !/^[a-zA-Z0-9][a-zA-Z0-9._+-]*$/u.test(root.slice(prefix.length))) {
    throw new Error('A backup plugin package has an invalid location.');
  }
  return path.join(userData, root);
}

function readPluginRows(db: DatabaseSync) {
  const rows = db.prepare('SELECT id, payload FROM plugin_installs').all() as PluginRow[];
  return rows.map(({ id, payload }) => {
    const record = JSON.parse(payload) as PluginPayload;
    if (!record || record.id !== id || typeof record.root !== 'string'
      || (record.family !== 'agent' && record.family !== 'regular') || (record.bundled !== undefined && record.bundled !== true)) {
      throw new Error('A backup plugin record is invalid.');
    }
    return record;
  });
}

function savePluginRow(db: DatabaseSync, record: PluginPayload) {
  db.prepare('UPDATE plugin_installs SET payload = ? WHERE id = ?').run(JSON.stringify(record), record.id);
}

function makePluginPathsPortable(db: DatabaseSync, userData: string) {
  for (const record of readPluginRows(db)) {
    record.root = path.relative(userData, record.root).split(path.sep).join('/');
    packageRoot({ record, userData });
    savePluginRow(db, record);
  }
}

async function restorePluginPaths(db: DatabaseSync, root: string, userData: string) {
  for (const record of readPluginRows(db)) {
    const staged = packageRoot({ record, userData: root });
    const live = packageRoot({ record, userData });
    if (record.bundled === true) {
      // Bundled executable bytes must come from the app's own catalog after restore.
      await rm(staged, { recursive: true, force: true });
      record.mcpServers = [];
      delete record.contributions;
      delete record.digest;
    } else if (!(await optionalPathInfo(staged))?.isDirectory()) {
      throw new Error('An installed plugin is missing from the backup.');
    }
    savePluginRow(db, { ...record, root: live });
  }
}

async function copyDatabase({ userData, staging, name }: { userData: string; staging: string; name: typeof databaseNames[number] }) {
  const source = new DatabaseSync(path.join(userData, name), { readOnly: true });
  try {
    source.exec('PRAGMA busy_timeout = 5000');
    await backup(source, path.join(staging, name));
  } finally { source.close(); }
}

function captureAppDb({ db, userData, includesSecrets, keys, blobs }: {
  db: DatabaseSync; userData: string; includesSecrets: boolean; keys: KeyName[]; blobs: string[];
}) {
  makePluginPathsPortable(db, userData);
  if (includesSecrets) keys.push(...neededKeys(db));
  else scrubVault(db);
  blobs.push(...new Set(libraryItems(db).map((item) => item.sha256)));
}

export async function* captureWorkspace({ userData, staging, includesSecrets, env }: {
  userData: string; staging: string; includesSecrets: boolean; env: NodeJS.ProcessEnv;
}): AsyncGenerator<BackupFile> {
  const keys: KeyName[] = [];
  const blobs: string[] = [];
  for (const name of databaseNames) {
    await copyDatabase({ userData, staging, name });
    const source = path.join(staging, name);
    const db = new DatabaseSync(source);
    try {
      db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = DELETE');
      validateSqlite(db, name);
      if (name === 'app.db') captureAppDb({ db, userData, includesSecrets, keys, blobs });
    } finally { db.close(); }
    yield { name, source };
  }
  for (const name of keys) yield { name, source: Buffer.from(keyHex(overrideFor(name, env) ?? await keyFile(userData, name), name)) };
  for (const blob of blobs) {
    if (!sha256.test(blob)) throw new Error('A Library file has an invalid reference.');
    yield { name: 'library/' + blob, source: path.join(userData, 'library', blob) };
  }
  for (const relative of pluginRoots) yield* pluginFiles(userData, relative);
}

function validateLibrary(db: DatabaseSync, entries: Entry[]) {
  const files = new Map(entries.map((entry) => [entry.name, entry]));
  for (const item of libraryItems(db)) {
    const entry = files.get('library/' + item.sha256);
    if (entry?.sha256 !== item.sha256 || entry.size !== item.size) throw new Error('A Library file is missing or damaged.');
  }
}

async function validateKeys(db: DatabaseSync, root: string, env: NodeJS.ProcessEnv, encrypted: boolean) {
  if (!encrypted) {
    if (secretTables.some((table) => tableExists(db, table) && db.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get())) {
      throw new Error('An unencrypted backup contains vault records.');
    }
    return;
  }
  for (const name of keyNames) {
    const present = await optionalPathInfo(path.join(root, name));
    if (!present && !neededKeys(db).includes(name)) continue;
    const value = keyHex(await keyFile(root, name), name);
    const override = overrideFor(name, env);
    if (override !== undefined && keyHex(override, name) !== value) {
      throw new Error('This backup uses a different vault key from the current environment override.');
    }
  }
}

type VerifyPorts = {
  root: string; userData: string; entries: Entry[]; encrypted: boolean; env: NodeJS.ProcessEnv; prepareRestore: boolean;
};

async function verifyAppDb(db: DatabaseSync, { root, userData, entries, encrypted, env, prepareRestore }: VerifyPorts) {
  validateLibrary(db, entries);
  await validateKeys(db, root, env, encrypted);
  validatePluginFiles(db, entries, userData);
  if (!prepareRestore) return;
  db.exec('PRAGMA journal_mode = DELETE');
  await restorePluginPaths(db, root, userData);
}

export async function verifyWorkspace(ports: VerifyPorts) {
  for (const name of databaseNames) {
    const db = new DatabaseSync(path.join(ports.root, name), { readOnly: !ports.prepareRestore || name === 'chats.db' });
    try {
      db.exec('PRAGMA trusted_schema = OFF');
      validateSqlite(db, name);
      if (name === 'app.db') await verifyAppDb(db, ports);
    } finally { db.close(); }
  }
}

function validatePluginFiles(db: DatabaseSync, entries: Entry[], userData: string) {
  const names = new Set(entries.map(({ name }) => name));
  for (const record of readPluginRows(db)) {
    packageRoot({ record, userData });
    const manifest = record.family === 'agent' ? 'plugin.json' : 'jini.plugin.json';
    if (!names.has(record.root + '/' + manifest) && (!record.bundled || record.digest)) {
      throw new Error('An installed plugin is missing from the backup.');
    }
  }
}

export function verifyCapturedData({ staging, entries, userData }: { staging: string; entries: Entry[]; userData: string }) {
  const db = new DatabaseSync(path.join(staging, 'app.db'), { readOnly: true });
  try {
    validateLibrary(db, entries);
    validatePluginFiles(db, entries, userData);
  } finally { db.close(); }
}
