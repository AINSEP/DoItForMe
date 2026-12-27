import { isAbortFailure, reportExtensionFailure } from '../failures.ts';
import { describeFailure } from '../../core/tool-failure.ts';
import { randomUUID } from 'node:crypto';
import { copyFile, lstat, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { LibraryItem } from '@difm/contracts';
import type { SurfaceEmitter } from '@jini-ai/core';
import { z } from 'zod';
import { dataViewComponentId } from '@difm/contracts';
import { libraryReference } from '@difm/contracts';

export const resultSchema = z.object({
  assets: z.array(z.strictObject({ file: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,60}$/u),
    name: z.string().min(1).max(120).regex(/^[^/\\]+$/u), kind: z.enum(['image', 'video']) })).min(1).max(4),
  jobId: z.string().max(160).optional(),
});

export type MediaAccess = {
  chatId?: string;
  findImage: (reference: string) => LibraryItem;
  pathFor: (item: LibraryItem) => string;
  save: (input: { filePath: string; name: string; kind: 'image' | 'video' }[], signal: AbortSignal) => Promise<LibraryItem[]>;
  render: (input: { emit: SurfaceEmitter; surfaceId: string; create: boolean; root: import('zod').output<typeof import('@difm/contracts').dataViewRoot> }) => Promise<void>;
};

export function sourceImage(access: MediaAccess, reference: string | undefined) {
  if (!reference) return undefined;
  const item = access.findImage(reference);
  if (item.kind !== 'image' || !['image/png', 'image/jpeg', 'image/webp'].includes(item.mime) || item.size > 7 * 1024 * 1024) {
    throw new Error('Choose a PNG, JPEG, or WebP Library image up to 7 MiB.');
  }
  return item;
}

function mediaSurface(render: MediaAccess['render'], emit: SurfaceEmitter | undefined, title: string) {
  const surfaceId = randomUUID();
  let created = false;
  return async (content: string | LibraryItem[]) => {
    if (!emit) return;
    const blocks = typeof content === 'string' ? [{ type: 'card' as const, text: content }] :
      content.map((item) => item.kind === 'image' ? { type: 'image' as const, title: item.name, alt: item.name,
        reference: libraryReference(item) } : { type: 'card' as const, title: item.name, text: `Saved to Library Media · ${libraryReference(item)}` });
    await render({ emit, surfaceId, create: !created, root: { id: 'root', component: dataViewComponentId, title, blocks } });
    created = true;
  };
}

async function followProgress(directory: string, signal: AbortSignal, show: (message: string) => Promise<void>) {
  let last: string | undefined;
  while (!signal.aborted) {
    const message = await readFile(path.join(directory, 'progress.txt'), 'utf8').catch((error: unknown) => { if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') reportExtensionFailure(error, 'Read provider progress'); return ''; });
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
  const show = mediaSurface(access.render, emit, title);
  const publish = async (message: string) => {
    reportProgress?.(message);
    await show(message);
  };
  const monitor = emit || reportProgress ? followProgress(directory, AbortSignal.any([signal, end.signal]), publish).catch((error: unknown) => { if (!isAbortFailure(error)) reportExtensionFailure(error, 'Monitor provider progress'); }) : undefined;
  try {
    if (source) await copyFile(access.pathFor(source), path.join(directory, 'input-image'));
    const result = resultSchema.parse(await run({ directory, inputMime: source?.mime }));
    end.abort();
    await monitor;
    signal.throwIfAborted();
    const items = await access.save(result.assets.map(({ file, name, kind }) => ({ filePath: path.join(directory, file), name, kind })), signal).catch((error: unknown) => {
      throw describeFailure(error, 'The provider returned media, but it could not be saved to the Library. Check provider history before generating again.');
    });
    await show(items).catch((error: unknown) => reportExtensionFailure(error, 'Show saved media'));
    const saved = items.map((item) => ({ name: item.name, kind: item.kind, reference: libraryReference(item) }));
    reportProgress?.('Saved to Library Media · ' + saved.map(({ reference }) => reference).join(', '));
    return { jobId: result.jobId, items: saved };
  } catch (error) {
    end.abort();
    await monitor;
    if (!signal.aborted) await show('Generation could not be completed. Check the command result for details.').catch((error: unknown) => reportExtensionFailure(error, 'Show the media generation failure'));
    throw error;
  } finally {
    end.abort();
    await monitor;
    await rm(directory, { recursive: true, force: true }).catch((error: unknown) => reportExtensionFailure(error, 'Clean up temporary provider media'));
  }
}
