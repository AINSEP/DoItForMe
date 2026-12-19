import { createHash } from 'node:crypto';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, open, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { ObjectStore, StagedObjectWriter } from '@jini-ai/core/object-store';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { maxLibraryFileBytes, type BlobKey, type StagedLibraryBlob } from '../core/ports.js';
import { identifyLibraryFile } from './file-kind.js';

const headLimit = 64 * 1024;
const shaPattern = /^[0-9a-f]{64}$/u;
const stagingPrefix = '.import-';
const pendingObject = /^[0-9a-f]{64}\.[0-9a-f-]{36}\.tmp$/u;

function stageMeter({ limit }: { limit: number }) {
  const hash = createHash('sha256');
  const head = Buffer.alloc(headLimit);
  let size = 0;
  const stream = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      const offset = size;
      size += chunk.length;
      if (size > limit) return callback(new Error(`Files can be up to ${limit / 1024 ** 2} MB.`));
      hash.update(chunk);
      if (offset < head.length) chunk.copy(head, offset, 0, head.length - offset);
      callback(null, chunk);
    },
  });
  return { stream, info: () => ({ sha256: hash.digest('hex'), size, head: head.subarray(0, size) }) };
}

async function stageFile({ filePath, limit, consume }: {
  filePath: string; limit: number; consume: (input: { source: Readable }) => Promise<StagedLibraryBlob>;
}) {
  const file = await open(filePath, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error('Choose a regular file.');
    if (stat.size > limit) throw new Error(`Files can be up to ${limit / 1024 ** 2} MB.`);
    return await consume({ source: file.createReadStream({ autoClose: false }) });
  } finally {
    await file.close();
  }
}

async function readAtMost({ filePath, limit }: { filePath: string; limit: number }) {
  const file = await open(filePath, 'r');
  try {
    const bytes = Buffer.alloc(limit);
    let offset = 0;
    while (offset < limit) {
      const { bytesRead } = await file.read(bytes, offset, limit - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    return bytes.subarray(0, offset);
  } finally {
    await file.close();
  }
}

async function stageInto({ root, name, source, limit, write }: {
  root: string; name: string; source: Readable; limit: number; write: StagedObjectWriter;
}): Promise<StagedLibraryBlob> {
  const directory = await mkdtemp(path.join(root, stagingPrefix));
  const temporary = path.join(directory, 'bytes');
  const discard = () => rm(directory, { force: true, recursive: true });
  try {
    const meter = stageMeter({ limit });
    await pipeline(source, meter.stream, createWriteStream(temporary, { flags: 'wx', mode: 0o600 }));
    const { head, ...info } = meter.info();
    return {
      info: { ...info, ...await identifyLibraryFile({ name, head }) },
      publish: () => write({
        key: info.sha256, byteLength: info.size, sha256: info.sha256,
        openChunks: () => createReadStream(temporary),
      }),
      discard,
    };
  } catch (error) {
    await discard();
    throw error;
  }
}

export function createLibraryFiles({ root, store, write }: {
  root: string; store: Pick<ObjectStore, 'delete'>; write: StagedObjectWriter;
}) {
  const keyOf = ({ sha256 }: BlobKey) => {
    if (!shaPattern.test(sha256)) throw new Error('Invalid library blob key.');
    return sha256;
  };
  const blobPath = (input: BlobKey) => path.join(root, keyOf(input));
  const stage = async ({ name, source, limit }: { name: string; source: Readable; limit: number }) => {
    await mkdir(root, { recursive: true, mode: 0o700 });
    return stageInto({ root, name, source, limit, write });
  };
  return {
    blobPath,
    remove: (input: BlobKey) => store.delete({ key: keyOf(input) }),
    stageBytes: ({ name, bytes, limit = maxLibraryFileBytes }: { name: string; bytes: Uint8Array; limit?: number }) =>
      stage({ name, source: Readable.from([bytes]), limit }),
    stageFile: ({ name, filePath, limit = maxLibraryFileBytes }: { name: string; filePath: string; limit?: number }) =>
      stageFile({ filePath, limit, consume: ({ source }) => stage({ name, source, limit }) }),
    read: ({ sha256, limit }: BlobKey & { limit: number }) => readAtMost({ filePath: blobPath({ sha256 }), limit }),
    recover: async ({ hasBlob }: { hasBlob: (input: BlobKey) => boolean }) => {
      await mkdir(root, { recursive: true, mode: 0o700 });
      for (const entry of await readdir(root, { withFileTypes: true })) {
        if (entry.isDirectory() && entry.name.startsWith(stagingPrefix)) {
          await rm(path.join(root, entry.name), { force: true, recursive: true });
        }
        if (entry.isFile() && (pendingObject.test(entry.name) || (shaPattern.test(entry.name) && !hasBlob({ sha256: entry.name })))) {
          await store.delete({ key: entry.name });
        }
      }
    },
  };
}
