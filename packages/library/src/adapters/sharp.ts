const rasterTypes = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/tiff', 'image/avif', 'image/heic', 'image/heif',
]);

export function createImageThumbnail(_input: Record<string, never>) {
  return async ({ filePath, mime }: { filePath: string; mime: string }) => {
    if (!rasterTypes.has(mime)) return undefined;
    try {
      const { default: sharp } = await import('sharp');
      return await sharp(filePath, { limitInputPixels: 40_000_000, pages: 1 })
        .timeout({ seconds: 6 }).autoOrient().resize({ width: 480, height: 360, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#fff' }).jpeg({ quality: 77 }).toBuffer();
    } catch {
      return undefined;
    }
  };
}
