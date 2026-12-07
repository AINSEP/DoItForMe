import type { LibraryItem } from '../../core/index.js';
import type { ImageProcessor } from '../../core/image-processor.js';
import type { ScanRaster, ScanSource } from '../../core/index.js';
import { canScan } from '@difm/contracts';
import type { LibraryFileStore } from '../../core/index.js';

const maxSourceBytes = 64 * 1024 * 1024;

export type OpenPdfRaster = (input: { bytes: Uint8Array }) => Promise<ScanSource>;

export async function openScan({ item, files, openPdfRaster, images }: { item: LibraryItem; files: LibraryFileStore; openPdfRaster: OpenPdfRaster; images: ImageProcessor }) {
  if (!canScan(item)) throw new Error('Choose a PDF or a supported photo.');
  if (item.size > maxSourceBytes) throw new Error('Choose a scan or photo up to 64 MiB.');
  if (item.mime === 'application/pdf') {
    const bytes = await files.read({ ...item, limit: item.size });
    if (bytes.length !== item.size) throw new Error('The PDF file is incomplete.');
    return openPdfRaster({ bytes });
  }
  return {
    pageCount: 1,
    raster: async (): Promise<ScanRaster> => {
      const photo = await images.raster({ filePath: files.blobPath(item), mime: item.mime, width: 2400, height: 2400, quality: 92 }).catch(photoFailure);
      if (!photo) throw new Error('Could not decode this photo. Try opening it as a JPEG or PNG.');
      return { bytes: photo.data, width: photo.info.width, height: photo.info.height };
    },
    close: async () => {},
  };
}

function photoFailure(error: unknown) {
  if (error instanceof Error && error.name === 'ImageCapabilityError') throw error;
  return undefined;
}
