import { CommandRefusal } from '@difm/commands';
import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

/** Where a file came from. A category only: a URL can carry a token, so it is never stored. */
export type DownloadCategory = 'browser' | 'export';
export type DownloadReceipt = {
  id: string; path: string; name: string; mime: string; size: number; sha256: string; source: DownloadCategory; completedAt: number;
};
export type DownloadedFile = { name: string; mime: string; size: number; bytes: Buffer };

/** The largest file the loader hands out: the attachment limit of common mail providers. */
export const maxDownloadLoadBytes = 25 * 1024 * 1024;
const retained = 200;
const headBytes = 4100;
const listWaitMs = 2_000;
const columns = 'id, path, name, mime, size, sha256, source, completed_at AS completedAt';
const newest = 'ORDER BY completed_at DESC, rowid DESC';

type Identify = (input: { name: string; head: Uint8Array }) => Promise<{ mime: string }>;
type Ports = {
  db: DatabaseSync; identify: Identify; report(error: unknown): void; now?: () => number;
  hash?: typeof fingerprint; waitMs?: number;
};

async function fingerprint(file: string) {
  const hash = createHash('sha256');
  const head: Buffer[] = [];
  let size = 0;
  for await (const chunk of createReadStream(file) as AsyncIterable<Buffer>) {
    if (size < headBytes) head.push(chunk.subarray(0, headBytes - size));
    size += chunk.length;
    hash.update(chunk);
  }
  return { size, sha256: hash.digest('hex'), head: Buffer.concat(head) };
}

const unavailable = (cause?: unknown) => new CommandRefusal('INPUT', 'That downloaded file was moved or removed. Download it again.', { cause });
const changed = () => new CommandRefusal('INPUT', 'That downloaded file changed after it was downloaded. Download it again.');

async function readExactly(file: FileHandle, size: number) {
  // One spare byte shows that the file grew.
  const bytes = Buffer.alloc(size + 1);
  let offset = 0;
  while (offset < bytes.length) {
    const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
    if (!bytesRead) break;
    offset += bytesRead;
  }
  return bytes.subarray(0, offset);
}

/** Read once and check those exact bytes. Callers use the returned buffer, never the path. */
async function readVerified(receipt: DownloadReceipt): Promise<DownloadedFile> {
  const file = await open(receipt.path, 'r').catch((error: unknown) => { throw unavailable(error); });
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw unavailable();
    if (stat.size !== receipt.size) throw changed();
    const bytes = await readExactly(file, receipt.size);
    if (bytes.length !== receipt.size || createHash('sha256').update(bytes).digest('hex') !== receipt.sha256) throw changed();
    return { name: receipt.name, mime: receipt.mime, size: receipt.size, bytes };
  } finally {
    await file.close();
  }
}

function present({ path: file, size }: DownloadReceipt) {
  const stat = statSync(file, { throwIfNoEntry: false });
  return Boolean(stat?.isFile() && stat.size === size);
}

/** The table is step 0006 of the app storage ledger, which runs before any service starts. */
export function createDownloadReceipts({ db, identify, report, now = Date.now, hash = fingerprint, waitMs = listWaitMs }: Ports) {
  const insert = db.prepare('INSERT OR REPLACE INTO download_receipts (id, path, name, mime, size, sha256, source, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const prune = db.prepare(`DELETE FROM download_receipts WHERE id NOT IN (SELECT id FROM download_receipts ${newest} LIMIT ${retained})`);
  const pending = new Set<Promise<void>>();
  let lastCompletedAt = 0;
  const settled = async () => { await Promise.all(pending); };
  const save = async ({ id, file, source, completedAt }: { id: string; file: string; source: DownloadCategory; completedAt: number }) => {
    const { size, sha256, head } = await hash(file);
    const name = path.basename(file);
    const { mime } = await identify({ name, head });
    insert.run(id, file, name, mime, size, sha256, source, completedAt);
    prune.run();
  };
  const find = (id: string) => db.prepare(`SELECT ${columns} FROM download_receipts WHERE id = ?`).get(id) as DownloadReceipt | undefined;
  const requireReceipt = (id: string) => {
    const receipt = find(id);
    if (!receipt) throw new CommandRefusal('INPUT', 'There is no download with that id. List recent downloads and choose one.');
    return receipt;
  };
  return {
    /** Hashing runs after the caller returns. A slow or stuck file does not hold back later ones. */
    record: (input: { id: string; file: string; source: DownloadCategory }) => {
      // Strictly increasing, so the list keeps completion order whichever hash ends first.
      const completedAt = lastCompletedAt = Math.max(now(), lastCompletedAt + 1);
      const task: Promise<void> = save({ ...input, completedAt }).catch(report).finally(() => pending.delete(task));
      pending.add(task);
    },
    settled,
    /** Waits briefly for hashing. False means a download is still being recorded. */
    recorded: () => new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), waitMs);
      void settled().then(() => { clearTimeout(timer); resolve(true); });
    }),
    find, require: requireReceipt,
    latest: () => db.prepare(`SELECT ${columns} FROM download_receipts ${newest} LIMIT 1`).get() as DownloadReceipt | undefined,
    list: (limit: number) => (db.prepare(`SELECT ${columns} FROM download_receipts ${newest} LIMIT ?`).all(limit) as DownloadReceipt[])
      .map((receipt) => ({ id: receipt.id, name: receipt.name, type: receipt.mime, size: receipt.size,
        downloadedAt: new Date(receipt.completedAt).toISOString(), source: receipt.source, available: present(receipt) })),
    load: async ({ id }: { id: string }): Promise<DownloadedFile> => {
      const receipt = requireReceipt(id);
      if (receipt.size > maxDownloadLoadBytes) {
        throw new CommandRefusal('INPUT', `That file is larger than ${maxDownloadLoadBytes / 1024 ** 2} MB. Import it from its folder instead.`);
      }
      return readVerified(receipt);
    },
  };
}

export type DownloadReceipts = ReturnType<typeof createDownloadReceipts>;
