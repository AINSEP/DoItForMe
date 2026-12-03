import { sanitizeSvg, svgMime } from './svg.js';

const rasterTypes = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/tiff', 'image/avif', 'image/heic', 'image/heif',
]);

/** Raster files pass through by path; an SVG is sanitized first, so the rasterizer never follows its references. */
async function imageInput({ filePath, mime }: { filePath: string; mime: string }) {
  if (rasterTypes.has(mime)) return filePath;
  if (mime !== svgMime) return undefined;
  const { readFile, stat } = await import('node:fs/promises');
  if ((await stat(filePath)).size > 4 * 1024 * 1024) return undefined;
  return Buffer.from(sanitizeSvg(await readFile(filePath, 'utf8')));
}

export function createImageRaster({ width = 480, height = 360, quality = 77 }: { width?: number; height?: number; quality?: number }) {
  return async ({ filePath, mime }: { filePath: string; mime: string }) => {
    try {
      const input = await imageInput({ filePath, mime });
      if (!input) return undefined;
      const { default: sharp } = await import('sharp');
      return await sharp(input, { limitInputPixels: 40_000_000, pages: 1 })
        .timeout({ seconds: 6 }).autoOrient().resize({ width, height, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#fff' }).jpeg({ quality }).toBuffer({ resolveWithObject: true });
    } catch {
      return undefined;
    }
  };
}

export function createImageThumbnail(options: Parameters<typeof createImageRaster>[0]) {
  const raster = createImageRaster(options);
  return async (input: Parameters<typeof raster>[0]) => (await raster(input))?.data;
}

export async function renderLocalSvg(svg: string) {
  const { default: sharp } = await import('sharp');
  return sharp(Buffer.from(svg), { limitInputPixels: 1_000_000 }).timeout({ seconds: 6 }).png().toBuffer();
}
