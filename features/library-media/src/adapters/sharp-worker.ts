import { readFile, stat } from 'node:fs/promises';
import { parentPort } from 'node:worker_threads';
import sharp, { type Sharp } from 'sharp';
import type { ImageInput, RasterOptions, Transform } from '../core/image-processor.js';
import { sanitizeSvg, svgMime } from './svg.js';

const rasterTypes = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/tiff', 'image/avif', 'image/heic', 'image/heif',
]);

/** Raster files pass through by path; an SVG is sanitized first, so the rasterizer never follows its references. */
async function imageInput({ filePath, mime }: { filePath: string; mime: string }) {
  if (rasterTypes.has(mime)) return filePath;
  if (mime !== svgMime) return undefined;
  if ((await stat(filePath)).size > 4 * 1024 * 1024) return undefined;
  return Buffer.from(sanitizeSvg(await readFile(filePath, 'utf8')));
}

async function raster({ filePath, mime, width, height, quality = 77, format }: ImageInput & RasterOptions) {
  const input = await imageInput({ filePath, mime });
  if (!input) return undefined;
  const image = sharp(input, { limitInputPixels: 40_000_000, pages: 1 }).timeout({ seconds: 6 }).autoOrient();
  if (format === 'png') {
    if (width || height) image.resize({ width, height, fit: 'inside', withoutEnlargement: true });
    return image.png().toBuffer({ resolveWithObject: true });
  }
  return image.resize({ width: width ?? 480, height: height ?? 360, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#fff' }).jpeg({ quality }).toBuffer({ resolveWithObject: true });
}

async function renderLocalSvg(svg: string) {
  return sharp(Buffer.from(svg), { limitInputPixels: 1_000_000 }).timeout({ seconds: 6 }).png().toBuffer();
}

const options = { limitInputPixels: 40_000_000, failOn: 'error', pages: 1 } as const;
const maxBytes = 16_000_000;

function operate(image: Sharp, change: Transform) {
  switch (change.op) {
    case 'crop': return image.extract({ left: change.left, top: change.top, width: change.width, height: change.height });
    case 'rotate': return image.rotate(change.degrees);
    case 'resize': return image.resize({ width: change.width, height: change.height, fit: change.fit ?? 'inside', background: '#00000000' });
    case 'convert': return image;
  }
}

function rasterFormat(format?: string) {
  if (format === 'jpeg' || format === 'png' || format === 'webp' || format === 'avif') return format;
  return 'png';
}

async function imageDimensions(filePath: string) {
  const metadata = await sharp(filePath, options).metadata();
  return metadata.autoOrient;
}

async function transformImage({ filePath, change }: { filePath: string; change: Transform }) {
  const input = sharp(filePath, options).timeout({ seconds: 10 });
  const metadata = await input.metadata();
  if ((metadata.pages ?? 1) > 1) throw new Error('This operation needs a single-frame image.');
  const format = change.op === 'convert' ? change.format : rasterFormat(metadata.format);
  if (change.op === 'resize') {
    const { width, height } = metadata.autoOrient;
    const outputHeight = change.height ?? Math.round(change.width * height / width);
    if (change.width * outputHeight > 40_000_000 || outputHeight > 8192) throw new Error('The resized image exceeds the dimension limit.');
  }
  const source = input.autoOrient();
  const image = operate(source, change);
  const { data, info } = await image.toFormat(format).toBuffer({ resolveWithObject: true });
  if (data.length > maxBytes) throw new Error('The edited image exceeds 16 MB.');
  const thumbnail = await sharp(data, options).resize(720, 480, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg().toBuffer();
  return { bytes: new Uint8Array(data), thumbnail: new Uint8Array(thumbnail), format, width: info.width, height: info.height };
}

async function prepare({ bytes, maxSide }: { bytes: Uint8Array; maxSide: number }) {
  const input = sharp(bytes, { limitInputPixels: 40_000_000, pages: 1 }).timeout({ seconds: 8 }).autoOrient();
  const metadata = await input.metadata();
  const resized = input.resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true });
  const alpha = Boolean(metadata.hasAlpha);
  const { data, info } = await (alpha ? resized.png() : resized.jpeg({ quality: 86 })).toBuffer({ resolveWithObject: true });
  const mime = alpha ? 'image/png' : 'image/jpeg';
  return { mime, bytes: data, width: info.width, height: info.height };
}

async function slice({ bytes, part, limit }: { bytes: Uint8Array; part: number; limit: number }) {
  const { width = 0, height = 0 } = await sharp(bytes).metadata();
  if (height <= part * 1.25) return undefined;
  const count = Math.min(limit, Math.ceil(height / part));
  const step = Math.ceil(height / count);
  return Promise.all(Array.from({ length: count }, (_, index) => {
    const top = index * step;
    return sharp(bytes).extract({ left: 0, top, width, height: Math.min(step, height - top) }).jpeg({ quality: 86 }).toBuffer();
  }));
}

const operations = { raster, prepare, slice, dimensions: imageDimensions, transform: transformImage, renderSvg: renderLocalSvg };
export type ImageOperation = keyof typeof operations;
export type ImageArguments<K extends ImageOperation> = Parameters<(typeof operations)[K]>[0];

type ImageJob = { [K in ImageOperation]: { id: number; op: K; input: ImageArguments<K> } }[ImageOperation];
async function execute(job: ImageJob) {
  switch (job.op) {
    case 'raster': return operations.raster(job.input);
    case 'prepare': return operations.prepare(job.input);
    case 'slice': return operations.slice(job.input);
    case 'dimensions': return operations.dimensions(job.input);
    case 'transform': return operations.transform(job.input);
    case 'renderSvg': return operations.renderSvg(job.input);
  }
}

if (parentPort) {
  const port = parentPort;
  port.on('message', (job: ImageJob) => {
    void execute(job).then(
      (value) => port.postMessage({ id: job.id, value }),
      (error: unknown) => port.postMessage({ id: job.id, error: error instanceof Error ? error.message : 'Image processing failed.' }),
    );
  });
  port.postMessage({ ready: true });
}
