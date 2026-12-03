import { createReadStream } from 'node:fs';
import { mkdtemp, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { encode } from '@msgpack/msgpack';
import { redactSecrets } from '../contracts/redaction.ts';
import { FILES_CHANNELS } from '../features/files/contracts/index.ts';
import { COMMAND_CHANNELS } from '../contracts/commands.ts';
import { LIBRARY_CHANNELS } from '../contracts/library.ts';
import { PDF_CHANNELS } from '../contracts/pdf.ts';
import { backupChannels } from '../contracts/workspace-backup.ts';
import { webBridge } from '../contracts/web-transport.ts';
import type { BrowserClient } from './browser-clients.ts';
import type { createBrowserPorts } from './browser-ports.ts';
import type { createIpcAdapter, Invocation } from './ipc-adapter.ts';
import { readInvocation, removeInvocation } from './request-files.ts';

type Ipc = ReturnType<typeof createIpcAdapter>;
type Ports = ReturnType<typeof createBrowserPorts>;
type Reply = { res: ServerResponse; value: unknown };

function sendValue({ res, value }: Reply) {
  res.setHeader('Content-Type', webBridge.binaryType);
  res.end(encode({ value }, { ignoreUndefined: true }));
}

async function sendDownload({ res, value, file }: Reply & { file: NonNullable<Invocation['download']> }) {
  const { size } = await stat(file.path);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Length', size);
  res.setHeader(webBridge.fileHeader, encodeURIComponent(file.name));
  res.setHeader(webBridge.resultHeader, encodeURIComponent(JSON.stringify(value)));
  await pipeline(createReadStream(file.path), res);
}

async function sendVideo({ res, value, media }: Reply & { media: Ports['media'] }) {
  const abort = new AbortController();
  const close = () => abort.abort();
  res.once('close', close);
  try {
    const stream = typeof value === 'string' ? await media({ url: value, signal: abort.signal }) : undefined;
    if (!stream?.ok || !stream.body) throw new Error('Video is unavailable.');
    res.setHeader('Content-Type', stream.headers.get('Content-Type') ?? 'application/octet-stream');
    res.setHeader('Content-Length', stream.headers.get('Content-Length') ?? '0');
    await pipeline(Readable.fromWeb(stream.body as ReadableStream<Uint8Array>), res);
  } finally { res.removeListener('close', close); }
}

function prepareInput({ channel, input, files }: { channel: string; input: unknown; files: string[] }) {
  if (channel === FILES_CHANNELS.drop) {
    const folderId = (input as { folderId?: unknown } | null)?.folderId;
    return { paths: files, ...(folderId === undefined ? {} : { folderId }) };
  }
  if (channel !== LIBRARY_CHANNELS.drop) return input;
  // Renderer-supplied paths never reach the file-system handler.
  const taskId = (input as { taskId?: unknown } | null)?.taskId;
  return { filePaths: files, ...(taskId === undefined ? {} : { taskId }) };
}

function isVideo({ channel, input }: { channel: string; input: unknown }) {
  return channel === LIBRARY_CHANNELS.request && (input as { type?: unknown } | null)?.type === 'play';
}

function reportFailure({ res, error }: { res: ServerResponse; error: unknown }) {
  if (res.headersSent || res.destroyed) { res.destroy(); return; }
  const systemCode = (error as NodeJS.ErrnoException | null)?.code;
  const message = error instanceof Error && !systemCode ? error.message : 'The local DIFM request failed.';
  res.statusCode = 400;
  res.setHeader('Content-Type', webBridge.binaryType);
  res.end(encode({ error: redactSecrets({ input: message }) }));
}

type Request = { req: IncomingMessage; res: ServerResponse; channel: string; client: BrowserClient };

function transferDirectory({ req, channel }: { req: IncomingMessage; channel: string }) {
  return channel === backupChannels.download || channel === PDF_CHANNELS.save || channel === COMMAND_CHANNELS.invoke || channel === LIBRARY_CHANNELS.request || req.headers['content-type']?.startsWith('multipart/form-data;');
}

function fileDownload({ channel, input }: { channel: string; input: unknown }) {
  return channel === FILES_CHANNELS.request && (input as { type?: unknown } | null)?.type === 'download';
}

export function createRpcHandler({ ipc, media }: { ipc: Ipc; media: Ports['media'] }, { temp = tmpdir } = {}) {
  const pending = new Set<Promise<void>>();
  const perform = async ({ req, res, channel, client }: Request) => {
    let directory: string | undefined;
    try {
      if (transferDirectory({ req, channel })) {
        directory = await mkdtemp(path.join(temp(), 'difm-transfer-'));
      }
      const { input, files } = await readInvocation({ req, channel, directory: directory ?? '' });
      if (fileDownload({ channel, input })) {
        directory = await mkdtemp(path.join(temp(), 'difm-transfer-'));
      }
      const scope: Invocation = { client, files, ...(directory ? { directory } : {}) };
      const value: unknown = await ipc.invoke({ channel, input: prepareInput({ channel, input, files }), scope });
      if (scope.download) await sendDownload({ res, value, file: scope.download });
      else if (isVideo({ channel, input })) await sendVideo({ res, value, media });
      else sendValue({ res, value });
    } catch (error) { reportFailure({ res, error }); }
    finally {
      if (directory) await removeInvocation({ directory }).catch(() => console.error('[difm] Could not remove temporary transfer files.'));
    }
  };
  const serve = async (input: Request) => {
    const work = perform(input);
    pending.add(work);
    try { await work; }
    finally { pending.delete(work); }
  };
  return { serve, drain: () => Promise.allSettled(pending) };
}
