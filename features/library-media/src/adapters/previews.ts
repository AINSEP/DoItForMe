import type { ImageProcessor } from '../core/image-processor.js';
import { createImageThumbnail } from './sharp.js';
import { createVideoPreview } from './ffmpeg.js';
import type { LibraryItem } from '../core/index.js';
import type { LibraryPreview } from '@difm/contracts';
import type { LibraryFileStore } from '../core/index.js';

function previewQueue() {
  let pending = Promise.resolve();
  return ({ work }: { work: () => Promise<LibraryPreview> }) => {
    const next = pending.then(work);
    pending = next.then(() => {}, () => {});
    return next;
  };
}

export function createLibraryPreviews({ files, env, platform, images }: {
  files: LibraryFileStore; images: ImageProcessor; env: NodeJS.ProcessEnv; platform: NodeJS.Platform;
}) {
  const image = createImageThumbnail({}, images);
  const video = createVideoPreview({ env, platform });
  const queuedImage = previewQueue();
  const queuedVideo = previewQueue();
  const cache = new Map<string, Promise<LibraryPreview>>();
  const controller = new AbortController();
  const writePreview = async ({ kind, mime, sha256 }: LibraryItem): Promise<LibraryPreview> => {
    if (controller.signal.aborted) return {};
    const filePath = files.blobPath({ sha256 });
    if (kind === 'image') return { thumbnail: await image({ filePath, mime }) };
    return video({ filePath, mime, signal: controller.signal });
  };
  return {
    close: () => controller.abort(),
    read: async (item: LibraryItem) => {
      if (item.kind !== 'image' && item.kind !== 'video') return {};
      const key = `${item.sha256}:${item.mime}`;
      const previous = cache.get(key);
      if (previous) return previous;
      const queue = item.kind === 'video' ? queuedVideo : queuedImage;
      const result = queue({ work: () => writePreview(item) });
      cache.set(key, result);
      const oldest = cache.keys().next().value;
      if (cache.size > 96 && oldest) cache.delete(oldest);
      return result;
    },
  };
}

export type LibraryPreviews = ReturnType<typeof createLibraryPreviews>;
