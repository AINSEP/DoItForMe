import type { Sharp } from 'sharp';

type Format = 'png' | 'jpeg' | 'webp' | 'avif';
type Transform =
  | { op: 'crop'; left: number; top: number; width: number; height: number }
  | { op: 'rotate'; degrees: number }
  | { op: 'resize'; width: number; height?: number; fit?: 'inside' | 'contain' | 'cover' | 'fill' }
  | { op: 'convert'; format: Format };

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

export async function imageDimensions(filePath: string) {
  const { default: sharp } = await import('sharp');
  const metadata = await sharp(filePath, options).metadata();
  return metadata.autoOrient;
}

export async function transformImage({ filePath, change }: { filePath: string; change: Transform }) {
  const { default: sharp } = await import('sharp');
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
