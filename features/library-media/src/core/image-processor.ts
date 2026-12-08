import type { MediaEdit } from '@difm/contracts';

export type Dimensions = { width: number; height: number };
export type RasterOptions = { width?: number; height?: number; quality?: number; format?: 'png' };
export type ImageInput = { filePath: string; mime: string };
export type Transform = Exclude<MediaEdit, { op: 'rename' | 'tag' }>;
export type RasterImage = { data: Uint8Array; info: Dimensions };
export type TransformedImage = Dimensions & {
  bytes: Uint8Array; thumbnail: Uint8Array; format: 'png' | 'jpeg' | 'webp' | 'avif';
};

export interface ImageProcessor {
  prepare: (input: { bytes: Uint8Array; maxSide: number }) => Promise<Dimensions & { mime: string; bytes: Uint8Array }>;
  slice: (input: { bytes: Uint8Array; part: number; limit: number }) => Promise<Uint8Array[] | undefined>;
  raster: (input: ImageInput & RasterOptions) => Promise<RasterImage | undefined>;
  dimensions: (filePath: string) => Promise<Dimensions>;
  transform: (input: { filePath: string; change: Transform }) => Promise<TransformedImage>;
  renderSvg: (svg: string) => Promise<Uint8Array>;
}

export class ImageCapabilityError extends Error {
  override readonly name = 'ImageCapabilityError';
  readonly code = 'image-processing-unavailable';
  constructor() { super('Image processing is unavailable on this installation.'); }
}
