import { mcpUiSandboxScheme } from '../../../contracts/mcp-ui-sandbox.ts';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { open } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { Library, LibraryItem } from '@difm/library-media';
import type { protocol as electronProtocol } from 'electron';
import { widgetFrameScheme } from '../../../contracts/plugin-ui.ts';
import type { LibraryFileStore } from '@difm/library-media';

const scheme = 'difm-media';
/** Video and audio stream through the same player route. */
const playable = ({ kind, mime }: Pick<LibraryItem, 'kind' | 'mime'>) => kind === 'video' || mime.startsWith('audio/');

export function registerLibraryScheme({ protocol }: { protocol: Pick<typeof electronProtocol, 'registerSchemesAsPrivileged'> }) {
  protocol.registerSchemesAsPrivileged([{ scheme, privileges: { standard: true, secure: true, stream: true } },
    { scheme: mcpUiSandboxScheme, privileges: { standard: true, secure: true } },
    { scheme: widgetFrameScheme, privileges: { standard: true, secure: true } }]);
}

function videoRange({ header, size }: { header: string | null; size: number }) {
  if (!header) return { start: 0, end: size - 1 };
  const range = /^bytes=(\d*)-(\d*)$/u.exec(header);
  if (!range) return;
  const [, from, to] = range;
  if (!from && !to) return;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(size - 1, Number(to)) : size - 1;
  if (start <= end && start < size) return { start, end };
}

async function streamVideo({ request, item, files }: { request: Request; item: LibraryItem; files: LibraryFileStore }) {
  const range = request.headers.get('range');
  const { size, mime } = item;
  const span = videoRange({ header: range, size });
  if (!span) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const { start, end } = span;
  const headers = new Headers({
    'Content-Type': mime, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'",
  });
  if (range) headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  const status = range ? 206 : 200;
  if (request.method === 'HEAD') return new Response(null, { status, headers });
  const file = await open(files.blobPath(item), 'r');
  const stream = file.createReadStream({ start, end, signal: request.signal });
  return new Response(Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>, { status, headers });
}

function matchesKey({ key, expected }: { key: string | null; expected: string }) {
  return !!key && /^[a-f0-9]{64}$/u.test(key) && timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(expected, 'hex'));
}

export function bindLibraryVideo({ protocol, library, files, token }: {
  protocol: Pick<typeof electronProtocol, 'handle'>; library: Library; files: LibraryFileStore; token: string;
}) {
  const key = ({ id }: { id: string }) => createHmac('sha256', token).update(id).digest('hex');
  protocol.handle(scheme, async (request) => {
    const url = new URL(request.url);
    const id = url.pathname.slice(1);
    const permitted = url.hostname === 'video' && matchesKey({ key: url.searchParams.get('key'), expected: key({ id }) })
      && (request.method === 'GET' || request.method === 'HEAD');
    const item = permitted ? library.get({ id }) : undefined;
    if (!item || !playable(item) || !item.size) return new Response(null, { status: 404 });
    return streamVideo({ request, item, files }).catch((error: unknown) => {
      // Keep filesystem paths and the reason for a missing blob outside the streaming protocol.
      if (error instanceof Error) return new Response(null, { status: 404 });
      throw error;
    });
  });
  return ({ id }: { id: string }) => {
    const item = library.get({ id });
    if (!item || !playable(item)) throw new Error('Video is unavailable.');
    return `${scheme}://video/${item.id}?key=${key({ id })}`;
  };
}
