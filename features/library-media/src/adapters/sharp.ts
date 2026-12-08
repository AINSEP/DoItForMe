import { optionalMediaFailure } from './optional-media.js';
import { Worker } from 'node:worker_threads';
import { ImageCapabilityError, type ImageInput, type ImageProcessor, type RasterOptions } from '../core/image-processor.js';
import type { ImageArguments, ImageOperation } from './sharp-worker.js';
import { workerEntry } from './worker-entry.js';

type Reply = { id: number; value: unknown } | { id: number; error: string };
type Waiting = { finish: (value: unknown) => void; fail: (error: Error) => void };

function imageWorker(failed: () => void) {
  const worker = new Worker(workerEntry({ owner: import.meta.url, stem: 'sharp-worker' }));
  const pending = new Map<number, Waiting>();
  let next = 0;
  let ready = false;
  const stopped = () => {
    worker.off('exit', stopped);
    failed();
    const error = ready ? new Error('The image processor stopped.') : new ImageCapabilityError();
    for (const { fail } of pending.values()) fail(error);
    pending.clear();
  };
  worker.once('error', stopped);
  worker.once('exit', stopped);
  worker.on('message', (reply: Reply | { ready: true }) => {
    if ('ready' in reply) { ready = true; return; }
    const request = pending.get(reply.id);
    if (!request) return;
    pending.delete(reply.id);
    if (!pending.size) worker.unref();
    if ('error' in reply) request.fail(new Error(reply.error));
    else request.finish(reply.value);
  });
  worker.unref();
  return <K extends ImageOperation>(op: K, input: ImageArguments<K>) => new Promise<unknown>((finish, fail) => {
    const id = ++next;
    pending.set(id, { finish, fail });
    worker.ref();
    worker.postMessage({ id, op, input });
  });
}

/** Keep Sharp out of the host module graph. A missing native binary fails only the image capability. */
export function createImageProcessor(): ImageProcessor {
  let run: ReturnType<typeof imageWorker> | undefined;
  const call = <K extends ImageOperation>(op: K, input: ImageArguments<K>) => {
    run ??= imageWorker(() => { run = undefined; });
    return run(op, input) as ReturnType<ImageProcessor[K]>;
  };
  return {
    prepare: (input) => call('prepare', input),
    slice: (input) => call('slice', input),
    raster: (input) => call('raster', input),
    dimensions: (filePath) => call('dimensions', filePath),
    transform: (input) => call('transform', input),
    renderSvg: (svg) => call('renderSvg', svg),
  };
}

export const imageProcessor = createImageProcessor();

export function createImageRaster(options: RasterOptions, images = imageProcessor) {
  return (input: ImageInput) => images.raster({ ...input, ...options }).catch(optionalMediaFailure);
}

export function createImageThumbnail(options: RasterOptions, images = imageProcessor) {
  const raster = createImageRaster(options, images);
  return async (input: ImageInput) => (await raster(input))?.data;
}

export async function renderLocalSvg(svg: string) {
  return Buffer.from(await imageProcessor.renderSvg(svg));
}
