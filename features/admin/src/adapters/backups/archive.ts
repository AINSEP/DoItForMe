import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { appendFile, lstat, mkdir, open, readdir, writeFile, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { syncFile } from './disk.ts';
import { vaultKeyFiles } from '@difm/contracts';
import { maxBackupBytes } from '@difm/contracts';

export const databaseNames = ['app.db', 'chats.db'] as const;
export const pluginRoots = ['plugins', 'agent-plugins'] as const;
export const directoryNames = ['library', ...pluginRoots] as const;
export const keyNames = vaultKeyFiles;
export const sha256 = /^[0-9a-f]{64}$/u;

const magic = Buffer.from('DIFMBAK1');
const maxManifestBytes = 16 * 1024 ** 2;
const maxEntries = 50_000;
const manifestEntry = z.strictObject({
  name: z.string().min(1).max(1200), size: z.number().int().nonnegative(), sha256: z.string().regex(sha256),
});
const manifestSchema = z.strictObject({
  version: z.literal(1), createdAt: z.iso.datetime(), includesSecrets: z.boolean(), entries: z.array(manifestEntry).max(maxEntries),
});
type Entry = z.infer<typeof manifestEntry>;
type Manifest = z.infer<typeof manifestSchema>;
export type BackupFile = { name: string; source: string | Buffer };

function safeSegment(segment: string) {
  return Boolean(segment && segment !== '.' && segment !== '..' && !/[. ]$/u.test(segment)
    && !/[<>:"\\|?*\x00-\x1f\x7f]/u.test(segment)
    && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(segment));
}

function validateName(name: string, includesSecrets: boolean) {
  const [root, ...segments] = name.split('/');
  if (root === undefined || !name.split('/').every(safeSegment)) throw new Error('The backup contains an invalid file path.');
  if (!segments.length) {
    const roots: readonly string[] = includesSecrets ? [...databaseNames, ...keyNames] : databaseNames;
    if (roots.includes(root)) return;
  } else if (root === 'library' ? segments.length === 1 && sha256.test(segments[0]!) : (pluginRoots as readonly string[]).includes(root)) {
    return;
  }
  throw new Error('The backup contains an unexpected file.');
}

function assertLayout({ entries, includesSecrets }: Manifest, dataSize: number) {
  const files = new Set<string>();
  const parents = new Map<string, string>();
  let size = 0;
  for (const { name, size: length } of entries) {
    validateName(name, includesSecrets);
    const segments = name.split('/');
    const filename = name.normalize('NFC').toLowerCase();
    if (files.has(filename) || parents.has(filename)) throw new Error('The backup contains conflicting paths.');
    files.add(filename);
    for (let count = 1; count < segments.length; count++) {
      const parent = segments.slice(0, count).join('/');
      const key = parent.normalize('NFC').toLowerCase();
      if (files.has(key) || (parents.has(key) && parents.get(key) !== parent)) throw new Error('The backup contains conflicting paths.');
      parents.set(key, parent);
    }
    size += length;
  }
  if (size !== dataSize || !databaseNames.every((name) => entries.some((entry) => entry.name === name && entry.size > 0))) {
    throw new Error('The backup is incomplete.');
  }
}

function meter(limit: number) {
  const hash = createHash('sha256');
  let size = 0;
  const stream = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      if (size > limit) return done(new Error('The workspace exceeds the backup size limit.'));
      hash.update(chunk);
      done(null, chunk);
    },
  });
  return { stream, result: () => ({ size, sha256: hash.digest('hex') }) };
}

async function writeEntry(file: string, { name, source }: BackupFile, limit: number): Promise<Entry> {
  const measured = meter(limit);
  if (typeof source === 'string') {
    if (!(await lstat(source)).isFile()) throw new Error('Backups require regular workspace files.');
    await pipeline(createReadStream(source), measured.stream, createWriteStream(file, { flags: 'a' }));
  } else {
    await pipeline(Readable.from([source]), measured.stream, createWriteStream(file, { flags: 'a' }));
  }
  return { name, ...measured.result() };
}

export async function writeArchive({ file, sources, includesSecrets, createdAt }: {
  file: string; sources: AsyncIterable<BackupFile>; includesSecrets: boolean; createdAt: string;
}) {
  await writeFile(file, magic, { flag: 'wx', mode: 0o600 });
  const entries: Entry[] = [];
  let size = 0;
  for await (const source of sources) {
    validateName(source.name, includesSecrets);
    if (entries.length >= maxEntries) throw new Error('The workspace contains too many files for one backup.');
    const entry = await writeEntry(file, source, maxBackupBytes - size - maxManifestBytes - 128);
    size += entry.size;
    entries.push(entry);
  }
  const manifest = { version: 1, createdAt, includesSecrets, entries } satisfies Manifest;
  assertLayout(manifest, size);
  const metadata = Buffer.from(JSON.stringify(manifest));
  if (metadata.length > maxManifestBytes) throw new Error('The workspace backup manifest is too large.');
  const footer = Buffer.alloc(4);
  footer.writeUInt32BE(metadata.length);
  await appendFile(file, Buffer.concat([metadata, footer]));
}

export async function readAt(file: FileHandle, size: number, position: number) {
  const result = Buffer.alloc(size);
  let offset = 0;
  while (offset < size) {
    const { bytesRead } = await file.read(result, offset, size - offset, position + offset);
    if (!bytesRead) throw new Error('The backup is incomplete.');
    offset += bytesRead;
  }
  return result;
}

const catalogInvalidManifest = (cause: SyntaxError) => new Error('The backup manifest is invalid.', { cause });

async function readManifest(file: FileHandle) {
  const info = await file.stat();
  if (!info.isFile() || info.size < magic.length + 4 || info.size > maxBackupBytes) throw new Error('Invalid backup size.');
  if (!(await readAt(file, magic.length, 0)).equals(magic)) throw new Error('This is not a supported workspace backup.');
  const length = (await readAt(file, 4, info.size - 4)).readUInt32BE();
  const start = info.size - 4 - length;
  if (length > maxManifestBytes || start < magic.length) throw new Error('The backup manifest is invalid.');
  const metadata = await readAt(file, length, start);
  let value: unknown;
  try { value = JSON.parse(metadata.toString('utf8')); }
  catch (error) { if (!(error instanceof SyntaxError)) throw error; throw catalogInvalidManifest(error); }
  const manifest = manifestSchema.parse(value);
  assertLayout(manifest, start - magic.length);
  return manifest;
}

async function verifyEntry(source: string, entry: Entry, start: number, root?: string) {
  const target = root && path.join(root, entry.name);
  if (target) await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  if (!entry.size && target) await writeFile(target, '', { flag: 'wx', mode: 0o600 });
  const checked = meter(entry.size);
  if (entry.size) {
    const sink = target ? createWriteStream(target, { flags: 'wx', mode: 0o600 }) : new Writable({ write: (_chunk, _encoding, done) => done() });
    await pipeline(createReadStream(source, { start, end: start + entry.size - 1 }), checked.stream, sink);
  }
  const { size, sha256: checksum } = checked.result();
  if (size !== entry.size || checksum !== entry.sha256) throw new Error('A backup file failed checksum verification.');
  if (target) await syncFile(target);
}

export async function verifyArchive({ source, target, encrypted }: { source: string; target?: string; encrypted: boolean }) {
  const file = await open(source, 'r');
  try {
    const manifest = await readManifest(file);
    if (manifest.includesSecrets !== encrypted) throw new Error('The backup credential protection is invalid.');
    let start = magic.length;
    for (const entry of manifest.entries) {
      await verifyEntry(source, entry, start, target);
      start += entry.size;
    }
    return manifest;
  } finally {
    await file.close();
  }
}

export async function* pluginFiles(root: string, relative: string): AsyncGenerator<BackupFile> {
  const directory = path.join(root, relative);
  const info = await lstat(directory).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
  if (!info) return;
  if (!info.isDirectory()) throw new Error('A plugin directory is unavailable.');
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = relative + '/' + entry.name;
    if (name === 'agent-plugins/ws/difm/staging') continue;
    if (entry.isDirectory()) yield* pluginFiles(root, name);
    else if (entry.isFile()) yield { name, source: path.join(directory, entry.name) };
    else throw new Error('A plugin contains a file type that cannot be backed up.');
  }
}

export const backupFileName = (createdAt: string, encrypted: boolean, automatic?: import('@difm/contracts').AutomaticBackupInterval) =>
  'difm-' + createdAt.replace(/[-:.]/gu, '') + '-' + randomUUID().slice(0, 8) + (encrypted ? '-encrypted' : automatic ? `-automatic-${automatic}` : '') + '.difmbackup';
