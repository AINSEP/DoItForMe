import { randomUUID } from 'node:crypto';
import { copyFile, lstat, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { LibraryItem } from '@difm/library-media';
import type { SurfaceEmitter } from '@jini-ai/core';
import { z } from 'zod';
import { dataViewComponentId } from '../../contracts/chat-ui.ts';
import { libraryReference } from '../../contracts/library.ts';
import { emitChatSurface } from '../chat-render-tool.ts';
import { visibleItem } from '@difm/library-media/tools';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';

export const resultSchema = z.object({
  assets: z.array(z.strictObject({ file: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,60}$/u),
    name: z.string().min(1).max(120).regex(/^[^/\\]+$/u), kind: z.enum(['image', 'video']) })).min(1).max(4),
  jobId: z.string().max(160).optional(),
});

export type MediaAccess = { library: DesktopLibrary; chatId?: string; approved?: readonly string[] };

export function sourceImage(access: MediaAccess, reference: string | undefined) {
  if (!reference) return undefined;
  const item = visibleItem({ library: access.library.library, reference, chatId: access.chatId ?? '', approved: access.approved });
  if (item.kind !== 'image' || !['image/png', 'image/jpeg', 'image/webp'].includes(item.mime) || item.size > 7 * 1024 * 1024) {
    throw new Error('Choose a PNG, JPEG, or WebP Library image up to 7 MiB.');
  }
  return item;
}

function saveOutput({ access, directory, result, signal }: {
  access: MediaAccess; directory: string; result: z.output<typeof resultSchema>; signal: AbortSignal;
}) {
  const { library, files } = access.library;
  const link = access.chatId ? { kind: 'chat' as const, targetId: access.chatId } : undefined;
  const inputs = result.assets.map(({ file, name, kind }) => ({
    name, source: 'artifact', link, validate: () => signal.throwIfAborted(),
    stage: async () => {
      const filePath = path.join(directory, file);
      if (!(await lstat(filePath)).isFile()) throw new Error('Invalid generated file.');
      const staged = await files.stageFile({ name, filePath });
      if (staged.info.kind === kind) return staged;
      await staged.discard({});
      throw new Error('The generated file has an unexpected media type.');
    },
  }));
  return library.saveBatch({ inputs });
}

function mediaSurface(emit: SurfaceEmitter | undefined, title: string) {
  const surfaceId = randomUUID();
  let created = false;
  return async (content: string | LibraryItem[]) => {
    if (!emit) return;
    const blocks = typeof content === 'string' ? [{ type: 'card' as const, text: content }] :
      content.map((item) => item.kind === 'image' ? { type: 'image' as const, title: item.name, alt: item.name,
        reference: libraryReference(item) } : { type: 'card' as const, title: item.name, text: `Saved to Library Media · ${libraryReference(item)}` });
    await emitChatSurface({ emit, surfaceId, create: !created, root: { id: 'root', component: dataViewComponentId, title, blocks } });
    created = true;
  };
}

async function followProgress(directory: string, signal: AbortSignal, show: (message: string) => Promise<void>) {
  let last: string | undefined;
  while (!signal.aborted) {
    const message = await readFile(path.join(directory, 'progress.txt'), 'utf8').catch(() => '');
    if (message && message !== last && message.length <= 120) {
      last = message;
      await show(message);
    }
    await delay(1_000, undefined, { signal });
  }
}

export async function generateMedia({ access, source, title, signal, emit, reportProgress, run }: {
  access: MediaAccess; source?: LibraryItem; title: string; signal: AbortSignal; emit?: SurfaceEmitter; reportProgress?: (message: string) => void;
  run: (output: { directory: string; inputMime?: string }) => Promise<unknown>;
}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'difm-plugin-'));
  const end = new AbortController();
  const show = mediaSurface(emit, title);
  const publish = async (message: string) => {
    reportProgress?.(message);
    await show(message);
  };
  const monitor = emit || reportProgress ? followProgress(directory, AbortSignal.any([signal, end.signal]), publish).catch(() => {}) : undefined;
  try {
    if (source) await copyFile(access.library.files.blobPath(source), path.join(directory, 'input-image'));
    const result = resultSchema.parse(await run({ directory, inputMime: source?.mime }));
    end.abort();
    await monitor;
    signal.throwIfAborted();
    const items = await saveOutput({ access, directory, result, signal }).catch(() => {
      throw new Error('The provider returned media, but it could not be saved to the Library. Check provider history before generating again.');
    });
    await show(items).catch(() => {});
    const saved = items.map((item) => ({ name: item.name, kind: item.kind, reference: libraryReference(item) }));
    reportProgress?.('Saved to Library Media · ' + saved.map(({ reference }) => reference).join(', '));
    return { jobId: result.jobId, items: saved };
  } catch (error) {
    end.abort();
    await monitor;
    if (!signal.aborted) await show('Generation could not be completed. Check the command result for details.').catch(() => {});
    throw error;
  } finally {
    end.abort();
    await monitor;
    await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}
