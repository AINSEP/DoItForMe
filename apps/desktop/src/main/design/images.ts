const maxDownload = 8 * 1024 * 1024;

export type PreparedImage = { mime: string; dataUrl: string; width: number; height: number };

/** Normalizes any raster to a bounded PNG or JPEG data URL with its display size. */
export async function prepareImage(bytes: Uint8Array, maxSide = 1600): Promise<PreparedImage> {
  const { default: sharp } = await import('sharp');
  const input = sharp(bytes, { limitInputPixels: 40_000_000, pages: 1 }).timeout({ seconds: 8 }).autoOrient();
  const metadata = await input.metadata();
  const resized = input.resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true });
  const alpha = Boolean(metadata.hasAlpha);
  const { data, info } = await (alpha ? resized.png() : resized.jpeg({ quality: 86 })).toBuffer({ resolveWithObject: true });
  const mime = alpha ? 'image/png' : 'image/jpeg';
  return { mime, dataUrl: `data:${mime};base64,${data.toString('base64')}`, width: info.width, height: info.height };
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
export async function sliceTall(dataUrl: string, part: number, limit = 5) {
  const { default: sharp } = await import('sharp');
  const bytes = dataUrlBytes(dataUrl);
  const { width = 0, height = 0 } = await sharp(bytes).metadata();
  if (height <= part * 1.25) return [dataUrl];
  const count = Math.min(limit, Math.ceil(height / part));
  const step = Math.ceil(height / count);
  return Promise.all(Array.from({ length: count }, async (_, index) => {
    const top = index * step;
    const slice = await sharp(bytes).extract({ left: 0, top, width, height: Math.min(step, height - top) }).jpeg({ quality: 86 }).toBuffer();
    return `data:image/jpeg;base64,${slice.toString('base64')}`;
  }));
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
