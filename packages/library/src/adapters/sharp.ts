const rasterTypes = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/tiff', 'image/avif', 'image/heic', 'image/heif',
]);

export function createImageRaster({ width = 480, height = 360, quality = 77 }: { width?: number; height?: number; quality?: number }) {
  return async ({ filePath, mime }: { filePath: string; mime: string }) => {
    if (!rasterTypes.has(mime)) return undefined;
    try {
      const { default: sharp } = await import('sharp');
      return await sharp(filePath, { limitInputPixels: 40_000_000, pages: 1 })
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
