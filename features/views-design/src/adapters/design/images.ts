import type { ImageProcessor } from '../../core/ports.ts';

const maxDownload = 8 * 1024 * 1024;

export type PreparedImage = { mime: string; dataUrl: string; width: number; height: number };

/** Normalizes any raster to a bounded PNG or JPEG data URL with its display size. */
export async function prepareImage(imageProcessor: ImageProcessor, bytes: Uint8Array, maxSide = 1600): Promise<PreparedImage> {
  const { bytes: image, mime, width, height } = await imageProcessor.prepare({ bytes, maxSide });
  return { mime, dataUrl: `data:${mime};base64,${Buffer.from(image).toString('base64')}`, width, height };
}

export function dataUrlBytes(dataUrl: string) {
  const comma = dataUrl.indexOf(',');
  return new Uint8Array(Buffer.from(dataUrl.slice(comma + 1), 'base64'));
}

export function imageContent(dataUrl: string, title: string) {
  const match = /^data:(image\/[a-z]+);base64,(.*)$/su.exec(dataUrl);
  if (!match) throw new Error('This image could not be read.');
  return { type: 'image' as const, mimeType: match[1]!, data: match[2]!, title };
}

/**
 * Splits a tall page capture into viewport-sized parts (at most `limit`) so an assistant can read each part at full
 * size; image inputs are scaled down to fit, which would make one tall page unreadable.
 */
export async function sliceTall(imageProcessor: ImageProcessor, dataUrl: string, part: number, limit = 5) {
  const slices = await imageProcessor.slice({ bytes: dataUrlBytes(dataUrl), part, limit });
  return slices?.map((image) => `data:image/jpeg;base64,${Buffer.from(image).toString('base64')}`) ?? [dataUrl];
}

/** Downloads one public image for the board; screens themselves never load network resources. */
export async function downloadImage(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal: AbortSignal.any([AbortSignal.timeout(15_000), ...(signal ? [signal] : [])]), redirect: 'follow' });
  if (!response.ok) throw new Error(`The image request failed with status ${response.status}.`);
  if (!response.headers.get('content-type')?.startsWith('image/')) throw new Error('The URL did not return an image.');
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > maxDownload) throw new Error('The image is larger than 8 MB.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > maxDownload) throw new Error('The image is larger than 8 MB.');
  return bytes;
}
