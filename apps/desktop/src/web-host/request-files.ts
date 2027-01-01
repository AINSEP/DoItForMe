import { getSystemErrorMessage, getSystemErrorName } from 'node:util';
import { RequestRefusal, UploadStorageError } from '../main/composition/diagnostics/catalog.ts';
import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { maxLibraryFileBytes } from '@difm/library-media';
import busboy from 'busboy';
import { decode } from '@msgpack/msgpack';
import { chatFileChannels, maxChatFiles, maxChatFilesBytes } from '../contracts/chat-files.ts';
import { FILES_CHANNELS } from '@difm/contracts/files';
import { CHAT_CHANNELS } from '../contracts/bridge.ts';
import { maxDeckExportBytes } from '../contracts/live-document.ts';
import { LIBRARY_CHANNELS } from '../contracts/library.ts';
import { NOTES_CHANNELS } from '../contracts/notes.ts';
import { maxPackageBytes, PLUGIN_CHANNELS } from '../contracts/plugins.ts';
import { PDF_CHANNELS } from '../contracts/pdf.ts';
import { backupChannels, maxBackupBytes } from '../contracts/workspace-backup.ts';
import { maxLibraryImportFiles, maxPdfOpenFiles } from '@difm/contracts';
import { webBridge } from '../contracts/web-transport.ts';

export const inputLimit = 8 * 1024 * 1024;
const limits = new Map<string, { count: number; size: number }>([
  [FILES_CHANNELS.drop, { count: maxLibraryImportFiles, size: maxLibraryFileBytes }],
  [LIBRARY_CHANNELS.drop, { count: maxLibraryImportFiles, size: maxLibraryFileBytes }],
  [PDF_CHANNELS.import, { count: maxPdfOpenFiles, size: 64 * 1024 * 1024 }],
  [backupChannels.restore, { count: 1, size: maxBackupBytes }],
  [NOTES_CHANNELS.import, { count: 1, size: 8 * 1024 * 1024 }],
]);

async function stagedPath({ directory, filename }: { directory: string; filename: string }) {
  const name = path.win32.basename(path.posix.basename(filename));
  if (!name || ['.', '..'].includes(name) || /[\u0000-\u001f]/u.test(name) || (process.platform === 'win32' && name.includes(':'))) {
    throw new RequestRefusal('BODY');
  }
  const parent = path.join(directory, randomUUID());
  await mkdir(parent, { mode: 0o700 });
  return path.join(parent, name);
}

function stageUpload({ directory, filename, stream }: {
  directory: string; filename: string; stream: Readable & { truncated?: boolean };
}) {
  return stagedPath({ directory, filename }).then(async (file) => {
    if (stream.destroyed) throw new RequestRefusal('CANCELLED');
    await pipeline(stream, createWriteStream(file, { flags: 'wx', mode: 0o600 }));
    if (stream.truncated) throw new RequestRefusal('TOO_LARGE');
    return file;
  }).catch((error: unknown) => {
    stream.resume();
    throw error;
  });
}

function stagingFailure(error: unknown) {
  if (error instanceof RequestRefusal) return error;
  if (!(error instanceof Error)) return new RequestRefusal('BODY');
  const { errno, path } = error as NodeJS.ErrnoException;
  // Filesystem messages include the upload name. Keep only the operating system's reason.
  if (path && typeof errno === 'number' && errno < 0) {
    return new UploadStorageError(`Could not stage upload (${getSystemErrorName(errno)}): ${getSystemErrorMessage(errno)}`);
  }
  return new RequestRefusal('BODY');
}

function uploadParser({ req, channel, directory }: { req: IncomingMessage; channel: string; directory: string }) {
  const limit = limits.get(channel);
  if (!limit || !fitsLength({ req, max: limit.count * (limit.size + 4096) + inputLimit })) throw new RequestRefusal('TOO_LARGE');
  const parser = busboy({ headers: req.headers, defParamCharset: 'utf8', limits: { fileSize: limit.size + 1, files: limit.count, fields: 1, fieldSize: inputLimit } });
  let payload: string | undefined;
  let invalid = false;
  let failure: Error | undefined;
  const uploads: Promise<string | undefined>[] = [];
  parser.on('field', (name, value, info) => {
    if (name !== 'request' || info.valueTruncated) invalid = true;
    else payload = value;
  });
  parser.on('file', (field, stream, { filename }) => {
    if (field !== 'file' || !filename) { invalid = true; stream.resume(); return; }
    uploads.push(stageUpload({ directory, filename, stream }).catch((error: unknown) => {
      failure ??= stagingFailure(error);
      return undefined;
    }));
  });
  parser.on('filesLimit', () => { invalid = true; });
  parser.on('fieldsLimit', () => { invalid = true; });
  return async () => {
    const parsing = await pipeline(req, parser).then(() => true, () => false);
    const files = await Promise.all(uploads);
    if (failure) throw failure;
    if (!parsing || invalid || !payload) throw new RequestRefusal('BODY');
    return { input: readInput({ payload }), files: files.filter((file) => file !== undefined) };
  };
}

export function fitsLength({ req, max }: { req: IncomingMessage; max: number }) {
  const length = Number(req.headers['content-length'] ?? NaN);
  return Number.isSafeInteger(length) && length >= 0 && length <= max;
}

function readInput({ payload }: { payload: string }): unknown {
  try { return (JSON.parse(payload) as { input?: unknown } | null)?.input; }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new RequestRefusal('BODY');
  }
}

function decodeInput(chunks: Buffer[]) {
  let value: unknown;
  try { value = decode(Buffer.concat(chunks)); }
  catch (error) { throw new RequestRefusal(error instanceof RangeError ? 'TOO_LARGE' : 'BODY'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestRefusal('BODY');
  return (value as { input?: unknown }).input;
}

function invocationLimit({ channel }: { channel: string }) {
  if (channel === chatFileChannels.upload) return maxChatFilesBytes + 16 * 1024;
  if (channel === CHAT_CHANNELS.liveDocument) return maxDeckExportBytes + 1024;
  if (channel === PLUGIN_CHANNELS.preview) return maxPackageBytes + 4096;
  return inputLimit;
}

function decodeChatUpload(input: unknown) {
  const upload = input as { files?: unknown[] } | null | undefined;
  if (!Array.isArray(upload?.files) || upload.files.length > maxChatFiles) return input;
  return { ...upload, files: upload.files.map((file) => {
    const attachment = file as { bytes?: unknown } | null;
    if (!(attachment?.bytes instanceof Uint8Array)) return file;
    return { ...attachment, bytes: Uint8Array.from(attachment.bytes).buffer };
  }) };
}

export async function readInvocation({ req, channel, directory }: { req: IncomingMessage; channel: string; directory: string }) {
  const contentType = req.headers['content-type'] ?? '';
  if (contentType.startsWith('multipart/form-data;')) return uploadParser({ req, channel, directory })();
  if (contentType !== webBridge.binaryType || !fitsLength({ req, max: invocationLimit({ channel }) })) throw new RequestRefusal('BODY');
  const chunks: Buffer[] = [];
  for await (const chunk of req as AsyncIterable<Buffer>) chunks.push(chunk);
  const input = decodeInput(chunks);
  return { input: channel === chatFileChannels.upload ? decodeChatUpload(input) : input, files: [] };
}

export function removeInvocation({ directory }: { directory: string }) {
  return rm(directory, { recursive: true, force: true });
}
