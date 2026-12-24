import { open, readFile } from 'node:fs/promises';
import { ImageCapabilityError, type ImageProcessor } from '../core/image-processor.js';
import type { LibraryFileStore, LibraryItem, LibraryPicture } from '../core/index.js';
import { identifyLibraryFile } from './file-kind.js';
import { rasterTypes } from './picture-types.js';
import { svgMime } from './svg.js';

const maxPictureBytes = 64 * 1024 * 1024;
const notPicture = 'This Library item is not a picture the app can show. Use library.get to read its details and text.';
const tooLarge = 'This picture is too large to look at. Pictures up to 64 MB, and SVG drawings up to 4 MB, can be looked at.';
const unreadable = 'This picture could not be opened. It may be damaged, in a format this computer cannot decode, or over 40 megapixels.';

/** The type comes from the bytes alone: the name and the stored type can both be wrong. */
async function typeOf(filePath: string) {
  const file = await open(filePath);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(64 * 1024), 0, 64 * 1024, 0);
    return (await identifyLibraryFile({ name: '', head: buffer.subarray(0, bytesRead) })).mime;
  } finally { await file.close(); }
}

/** The sharp worker cannot be interrupted, so a cancelled read stops waiting for it instead. */
function untilCancelled<T>(work: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const cancel = () => reject(signal.reason);
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
  });
}

type Job = { images: ImageProcessor; filePath: string; mime: string; longEdge: number; signal: AbortSignal };

/** An SVG goes through the path that sanitizes it first, and comes out as PNG. */
async function drawing({ images, filePath, mime, longEdge, signal }: Job): Promise<LibraryPicture> {
  const drawn = await untilCancelled(images.raster({ filePath, mime, width: longEdge, height: longEdge, format: 'png' }), signal);
  if (!drawn) return { refusal: tooLarge };
  return { mime: 'image/png', bytes: drawn.data, width: drawn.info.width, height: drawn.info.height };
}

async function photograph({ images, filePath, longEdge, signal }: Job): Promise<LibraryPicture> {
  const bytes = await readFile(filePath, { signal });
  const { mime, bytes: data, width, height } = await untilCancelled(images.prepare({ bytes, maxSide: longEdge }), signal);
  return { mime, bytes: data, width, height };
}

/** Turns a Library picture into something the assistant can see, no larger than `longEdge` on either side. */
export function createLibraryPicture({ files, images, longEdge }: {
  files: Pick<LibraryFileStore, 'blobPath'>; images: ImageProcessor; longEdge: number;
}) {
  return async ({ item, signal }: { item: LibraryItem; signal: AbortSignal }): Promise<LibraryPicture> => {
    if (item.kind !== 'image') return { refusal: notPicture };
    if (item.size > maxPictureBytes) return { refusal: tooLarge };
    try {
      const filePath = files.blobPath(item);
      const mime = await typeOf(filePath);
      if (mime !== svgMime && !rasterTypes.has(mime)) return { refusal: notPicture };
      const job = { images, filePath, mime, longEdge, signal };
      return await (mime === svgMime ? drawing(job) : photograph(job));
    } catch (error) {
      signal.throwIfAborted();
      return { refusal: error instanceof ImageCapabilityError ? error.message : unreadable };
    }
  };
}
